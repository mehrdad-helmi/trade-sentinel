import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from "@nestjs/platform-fastify";
import { resolve } from "node:path";
import { z } from "zod";
import type { Database } from "../database.ts";
import { adminAccess, sameSecret } from "./auth.ts";
import { command, control } from "./control.ts";
import { serviceHistory, recordService } from "./services.ts";
import { stagingSample, packet } from "./contract.ts";
import { ingest, overview, details } from "./store.ts";

class HoustonModule {}
Module({})(HoustonModule);
const credentials = z.strictObject({
  username: z.string().min(1).max(48),
  password: z.string().min(1).max(256),
  code: z.string().max(64),
});
const params = z.object({
  database: z.enum(["chita", "chita_staging", "houston"]).optional(),
  service: z
    .enum(["production", "staging", "houston", "postgres", "host"])
    .default("production"),
  page: z.enum(["users", "telegram", "incidents", "market", "daily", "system"]),
  q: z.string().max(128).default(""),
  offset: z.coerce.number().int().min(0).max(10000000).default(0),
  days: z.coerce
    .number()
    .pipe(z.union([z.literal(1), z.literal(7), z.literal(30)]))
    .default(1),
});
export async function applications(
  db: Database,
  options: {
    origin: string;
    key: string;
    token: string;
    source?: string;
    stagingToken?: string;
    staticFiles?: boolean;
    dispatch?: typeof control;
  },
) {
  const { origin, key, token } = options;
  const url = new URL(origin);
  const secure = url.protocol === "https:";
  if (
    origin !== url.origin ||
    (!secure && !["localhost", "127.0.0.1"].includes(url.hostname)) ||
    (!!options.stagingToken &&
      (options.stagingToken.length < 32 ||
        sameSecret(options.stagingToken, token))) ||
    token.length < 32
  )
    throw Error("Invalid Houston configuration");
  const auth = adminAccess(db, key);
  const name = secure ? "__Host-houston" : "houston";
  const cookie = (value: string) =>
    name +
    "=" +
    value +
    "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
    (value ? 28800 : 0) +
    (secure ? "; Secure" : "");
  const create = async (internal: boolean) => {
    const adapter = new FastifyAdapter({
      bodyLimit: internal ? 2097152 : 4096,
      trustProxy: !internal && secure ? (_ip, hop) => hop === 0 : false,
    });
    const app = await NestFactory.create<NestFastifyApplication>(
      HoustonModule,
      adapter,
      { logger: false },
    );
    return { app, api: adapter.getInstance() };
  };
  const { app, api } = await create(false);
  const { app: receiver, api: privateApi } = await create(true);
  privateApi.addHook("onRequest", async (req, res) => {
    const expected =
      req.routeOptions.url === "/v1/staging" ? options.stagingToken : token;
    if (
      !expected ||
      req.headers.origin ||
      !sameSecret(req.headers.authorization ?? "", "Bearer " + expected)
    )
      return res.code(401).send();
  });
  privateApi.post("/v1/staging", { bodyLimit: 8192 }, async (req, res) => {
    const result = stagingSample.safeParse(req.body);
    if (!result.success || Math.abs(result.data.at - Date.now()) > 45000)
      return res.code(400).send();
    await recordService(db, "staging", result.data);
    return res.code(204).send();
  });
  privateApi.post("/v1/diagnostics", async (req, res) => {
    const parsed = packet.safeParse(req.body);
    if (!parsed.success || parsed.data.source !== (options.source ?? "local"))
      return res.code(400).send();
    await ingest(db, parsed.data);
    return res.code(204).send();
  });
  const attempts = new Map<string, { until: number; count: number }>();
  let verifying = false;
  const publicPaths = new Set(["/api/login", "/api/recover", "/api/confirm"]);
  function session(cookies = "") {
    return (
      cookies
        .split(";")
        .map((s) => s.trim())
        .find((s) => s.startsWith(name + "="))
        ?.slice(name.length + 1) ?? ""
    );
  }
  api.addHook("onRequest", async (req, res) => {
    res
      .header("Cache-Control", "private, no-store")
      .header("X-Content-Type-Options", "nosniff")
      .header("Referrer-Policy", "no-referrer")
      .header(
        "Content-Security-Policy",
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
      );
    if (
      req.headers.host !== url.host ||
      (req.headers.origin && req.headers.origin !== origin) ||
      (req.method === "POST" &&
        (req.headers.origin !== origin || req.headers["x-houston"] !== "1"))
    )
      return res.code(403).send();
    const path = req.routeOptions.url ?? "";
    if (publicPaths.has(path)) {
      const now = Date.now();
      for (const [ip, a] of attempts) if (a.until <= now) attempts.delete(ip);
      const bucket = attempts.get(req.ip) ?? { count: 0, until: now + 60000 };
      if (attempts.size >= 5000 || ++bucket.count > 8)
        return res.code(429).send();
      attempts.set(req.ip, bucket);
    } else if (
      path.startsWith("/api/") &&
      !(await auth.valid(session(req.headers.cookie)))
    )
      return res.code(401).send();
  });
  for (const path of publicPaths)
    api.post(path, async (req, res) => {
      // Only one memory-intensive password verification runs at a time.
      if (verifying) return res.code(429).send();
      verifying = true;
      try {
        if (path === "/api/confirm") {
          const r = z
            .strictObject({
              ticket: z.string().length(43),
              code: z.string().length(6),
            })
            .safeParse(req.body);
          if (r.success) {
            const codes = await auth.finish(r.data.ticket, r.data.code);
            if (codes) return { codes };
          }
        } else {
          const result = credentials.safeParse(req.body);
          if (result.success) {
            const { username, password, code } = result.data;
            if (path === "/api/recover") {
              const data = await auth.begin(username, password, code);
              if (data) return data;
            } else {
              const value = await auth.login(username, password, code);
              if (value)
                return res
                  .header("Set-Cookie", cookie(value))
                  .send({ ok: true });
            }
          }
        }
        return res.code(401).send();
      } finally {
        verifying = false;
      }
    });
  api.post("/api/logout", async (req, res) => {
    await auth.logout(session(req.headers.cookie));
    return res.header("Set-Cookie", cookie("")).code(204).send();
  });
  const action = command.extend({
    code: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
  });
  let limit = { until: 0, count: 0 };
  api.post("/api/control", async (req, res) => {
    const input = action.safeParse(req.body);
    if (!input.success) return res.code(400).send();
    const { code, ...target } = input.data;
    const now = Date.now();
    if (now >= limit.until) limit = { until: now + 60000, count: 0 };
    if (++limit.count > 8) return res.code(429).send();
    if (
      target.service === "production" &&
      target.action !== "resume" &&
      (!code || !(await auth.confirmAction(code)))
    )
      return res.code(403).send();
    const status = await (options.dispatch ?? control)(target);
    if (status !== "completed")
      return res.code(status === "conflict" ? 409 : 503).send();
    return res.code(204).send();
  });
  api.get("/api/overview", async () => overview(db));
  api.get("/api/details", async (req, res) => {
    const parsed = params.safeParse(req.query);
    if (!parsed.success) return res.code(400).send();
    const { page, q, offset, days, service, database } = parsed.data;
    if (database && service !== "postgres") return res.code(400).send();
    if (service !== "production") {
      if (page !== "system" && page !== "daily") return res.code(400).send();
      return serviceHistory(
        db,
        service,
        page === "daily" ? 365 : days,
        database,
      );
    }
    return details(db, page, q, offset, days);
  });
  api.get("/healthz", async () => {
    await db.query("SELECT singleton FROM administrator LIMIT 1");
    return { ok: true, revision: process.env.REVISION ?? "local" };
  });
  if (options.staticFiles !== false)
    app.useStaticAssets({ root: resolve("dist-houston") });
  return { app, receiver };
}
