import { publisher, presence } from "./houston/publisher.ts";
import { experiment } from "./lab.ts";
import {
  basic,
  version,
  horizons,
  relative,
  series,
  type Depth,
} from "./lens.ts";
import { book } from "./logbook.ts";
import { rank, depth, type RadarRow } from "./radar.ts";
import { quiet } from "./portfolio.ts";

import { readFile } from "node:fs/promises";
import { center } from "./center.ts";
import type { Row, Prefs } from "./portfolio.ts";
import { traffic } from "./transport.ts";
import { effective, modes, pnl, type Mode, type Options } from "./model.ts";
import { frames } from "./market.ts";
import { i18n, isLanguage, type Language } from "./i18n.ts";
import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from "@nestjs/platform-fastify";
import { Server } from "socket.io";
import { Database } from "./database.ts";
import { isDeepStrictEqual } from "node:util";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  type History,
  type State,
  type Frame,
  type Metrics,
} from "./engine.ts";
import {
  defaults,
  validate,
  directions,
  zones,
  type Side,
  type Settings,
  type Notice,
  type Dashboard,
} from "./model.ts";
import { changes, crossingsByType } from "./alerts.ts";
import { archive, extend } from "./market.ts";
import { workspaces, catalog, type Workspace } from "./workspaces.ts";
import { initialPair, pair, decimal, validSymbol } from "./pairs.ts";
import { feed } from "./feed.ts";
import { compute } from "./compute.ts";
import { request } from "./transport.ts";
import type { Analysis } from "./analysis.ts";

import { accounts, sessionKey } from "./accounts.ts";
import { telegramBot } from "./telegram.ts";
import { localize, description, nearby } from "./locale.ts";
const {
  HOST = "127.0.0.1",
  PORT = "3000",
  PUBLIC_ORIGIN,
  TELEGRAM_TOKEN,
} = process.env;
if (
  PUBLIC_ORIGIN &&
  (!PUBLIC_ORIGIN.startsWith("https://") ||
    new URL(PUBLIC_ORIGIN).origin !== PUBLIC_ORIGIN)
)
  throw Error("Use an HTTPS origin without a trailing slash");
const clock = () => Math.floor(Date.now() / 1000);
mkdirSync("data", { recursive: true });
const db = new Database(process.env.DATABASE_URL);
await db.initialize();
function logFailure(task: string, error: unknown) {
  const code = (error as { code?: string })?.code;
  const http =
    error instanceof Error && /^Nobitex HTTP [0-9]+$/.test(error.message);
  console.warn(
    task,
    http
      ? (error as Error).message
      : code && /^[0-9A-Z]{5}$/.test(code)
        ? "PostgreSQL " + code
        : "Update failed",
  );
}
const users = accounts(db);
const journal = archive(db);
const store = workspaces(db),
  data = feed(journal),
  cpu = compute();
const markets = new Map<string, Partial<Dashboard>>();
const log = book(db);
let radar: RadarRow[] = [],
  radarTime = 0,
  depthBusy = false;
const books = new Map<string, Depth>();
let available = await store.list();
const reset = (): Record<Side, State> => ({
  Long: { stage: "Watching" },
  Short: { stage: "Watching" },
});
class MonitorModule {}
Module({})(MonitorModule);
const adapter = new FastifyAdapter({
  bodyLimit: 16 * 1024,
  // The loopback-only production port receives one sanitized hop from nginx.
  trustProxy:
    process.env.TRUST_PROXY === "true" ? (_address, hop) => hop === 0 : false,
});
const app = await NestFactory.create<NestFastifyApplication>(
  MonitorModule,
  adapter,
);
const api = adapter.getInstance();
const allowed = (host?: string, origin?: string) =>
  PUBLIC_ORIGIN
    ? host === new URL(PUBLIC_ORIGIN).host &&
      (!origin || origin === PUBLIC_ORIGIN)
    : !!host &&
      /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) &&
      (!origin || origin === "http://" + host || origin === "https://" + host);
const authenticated = new WeakMap<object, number>();
const who = (req: object) => authenticated.get(req)!;
const attempts = new Map<string, number>();
setInterval(() => attempts.clear(), 60000).unref();
api.addHook("onRequest", async (req, res) => {
  res
    .header("Cache-Control", "no-store")
    .header("X-Frame-Options", "DENY")
    .header("Referrer-Policy", "no-referrer");
  if (
    !allowed(req.headers.host, req.headers.origin) ||
    (req.method === "POST" && req.headers["x-chita"] !== "local")
  )
    return res.code(403).send({ error: "origin" });
  const path = req.routeOptions.url ?? req.url.split("?")[0];
  if (!path.startsWith("/api/")) return;
  if (req.method === "POST") {
    const auth = ["/api/login", "/api/signup"].includes(path);
    const key = req.ip + ":" + auth;
    const count = (attempts.get(key) ?? 0) + 1;
    attempts.set(key, count);
    if (count > (auth ? 20 : 100)) return res.code(429).send({ error: "slow" });
    if (auth) return;
  }
  const uid = await users.verify(sessionKey(req.headers.cookie));
  if (uid) authenticated.set(req, uid);
  else return res.code(401).send({ error: "expired" });
});

api.get("/healthz", async () => {
  await db.query("SELECT 1 FROM users LIMIT 1");
  return { ok: true, revision: process.env.REVISION ?? "local" };
});
// Expose only the webfont. Neither the license nor other data files are public.
api.get("/fonts/IRANYekanXVFaNumVF.woff2", async (_req, res) => {
  try {
    const data = await readFile("data/fonts/IRANYekanXVFaNumVF.woff2");
    return res
      .type("font/woff2")
      .header("Cache-Control", "private, max-age=86400")
      .header("Cross-Origin-Resource-Policy", "same-origin")
      .send(data);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT")
      console.warn("Persian webfont unavailable");
    return res.code(204).send();
  }
});
app.useStaticAssets({ root: resolve("dist") });
const io = new Server(app.getHttpServer(), {
  allowRequest: (req, done) =>
    done(null, allowed(req.headers.host, req.headers.origin)),
});
const shell = readFileSync("dist/index.html");
api.get("/market/:symbol", async (req, res) => {
  if (!validSymbol((req.params as { symbol: string }).symbol))
    return res.code(404).send();
  return res.type("text/html; charset=utf-8").send(shell);
});
for (const path of [
  "/dashboard",
  "/settings",
  "/help",
  "/notifications",
  "/market/:symbol/:tab",
])
  api.get(path, async (req, res) =>
    res.type("text/html; charset=utf-8").send(shell),
  );
api.get("/api/radar", async () => ({ rows: radar, time: radarTime }));
api.get("/api/paper", async (req) =>
  log.recent(who(req), String((req.query as any).symbol)),
);
api.post("/api/release", async (req) => {
  const uid = who(req);
  await log.dismiss(uid, version);
  await push(uid);
  return { ok: true };
});
api.get("/api/markets", async () => ({ symbols: available }));
const bot = telegramBot(TELEGRAM_TOKEN, users, (uid) => {
  void push(uid).catch((e) => logFailure("Telegram refresh", e));
});
const hub = center(db);
const diagnostics = publisher(db);
if (!diagnostics.enabled)
  await db.query("UPDATE diagnostic_state SET enabled=false WHERE enabled");
async function rows(uid: number): Promise<Row[]> {
  return Promise.all(
    (await hub.list(uid)).map(async (r) => {
      const symbol = String(r.symbol),
        w = await store.read(uid, symbol, false),
        s = w?.settings,
        m = markets.get(symbol);
      const live =
        r.active &&
        m?.status === "Live" &&
        w &&
        clock() - w.asOf < 45 &&
        clock() - w.asOf >= 0;
      const current = (side: Side) =>
        s && w && m?.bars
          ? effective(s, w.states[side], m.bars["1h"])
          : s?.mode === "Adaptive"
            ? undefined
            : s;
      return {
        symbol,
        star: !!r.star,
        active: !!r.active,
        asOf: w?.asOf ?? 0,
        price: live ? m.price : undefined,
        series: live
          ? (m.bars?.["1h"].slice(-24).map((b) => b.close) ?? [])
          : [],
        prices: s?.prices ?? [],
        position: s?.position,
        warning: s?.warning ?? 5,
        long: w?.states.Long.stage,
        short: w?.states.Short.stage,
        support: current("Short")?.support,
        level: current("Long")?.level,
        muted: s?.muted,
      };
    }),
  );
}
api.get("/api/portfolio", async (req) => {
  const uid = who(req);
  return {
    uid,
    rows: await rows(uid),
    messages: await hub.messages(uid, (await users.profile(uid)).language),
    prefs: await hub.prefs(uid),
  };
});
api.post("/api/favorite", async (req, res) => {
  const { symbol, on } = (req.body ?? {}) as { symbol: string; on: boolean };
  if (
    !validSymbol(symbol) ||
    typeof on !== "boolean" ||
    (on && !available.includes(symbol))
  )
    return res.code(400).send({ error: "market" });
  await hub.favorite(who(req), symbol, on);
  if (on) schedule(symbol);
  return { ok: true };
});
api.post("/api/preferences", async (req, res) =>
  (await hub.save(who(req), req.body as Prefs, clock()))
    ? { ok: true }
    : res.code(400).send({ error: "invalidSettings" }),
);
api.post("/api/read", async (req, res) => {
  const { id, seen } = (req.body ?? {}) as { id: number; seen: boolean };
  if (!Number.isSafeInteger(id) || id < 0 || typeof seen !== "boolean")
    return res.code(400).send({ error: "invalidSettings" });
  await hub.read(who(req), id, seen);
  return { ok: true };
});
api.get("/api/results", async (req) => hub.saved(who(req)));
api.post("/api/remove-result", async (req, res) => {
  const id = (req.body as { id?: number })?.id;
  if (!id || !Number.isSafeInteger(id))
    return res.code(400).send({ error: "invalidTest" });
  await hub.remove(who(req), id);
  return { ok: true };
});
let failed = 0,
  analysisMs = 0,
  gaps = 0;
api.post("/api/activity", async (req, res) => {
  const uid = who(req);
  if ((req.body as { uid?: number })?.uid !== uid)
    return res.code(403).send({ error: "origin" });
  if (diagnostics.enabled) await presence(db, uid);
  return { ok: true };
});
async function send(uid: number, text: string, alert = true) {
  if (!(await bot.info(uid)).telegram) {
    if (alert) diagnostics.outcome(uid, "Skipped");
    return;
  }
  void bot
    .send(uid, text)
    .then((ok) => {
      if (!ok) failed++;
      if (alert) diagnostics.outcome(uid, ok ? "Accepted" : "Failed");
    })
    .catch((e) => logFailure("Telegram send", e));
}
async function reports() {
  for (const uid of await hub.due(clock())) {
    const list = (await rows(uid)).filter((r) => !r.muted);
    if (!list.length) continue;

    const render = (lang: Language) => {
      const { t } = i18n(lang);
      return {
        title: t("digest"),
        body: list
          .map(
            (r) =>
              pair(r.symbol).label +
              " · " +
              (r.price
                ? decimal(r.price) +
                  (r.position
                    ? " · " +
                      t("profit") +
                      " " +
                      decimal(pnl(r.position, r.price))
                    : "")
                : t("app.paused")),
          )
          .join("\n")
          .slice(0, 3500),
      };
    };
    await dispatch(uid, "", {
      ...render("en"),
      fa: render("fa"),
      price: 0,
      time: clock(),
      category: "report",
    });
  }
}

function overview(symbol: string) {
  const rows = clock() - radarTime < 45 ? radar : [];
  const peers = rows.filter((r) => pair(r.symbol).quote === pair(symbol).quote);
  const a = rows.find((r) => r.symbol === symbol),
    b = rows.find(
      (r) => pair(r.symbol).base === pair(symbol).base && r.symbol !== symbol,
    );
  const anchor = rows.find((r) => r.symbol === "USDTIRT");
  return {
    breadth: peers.length
      ? (100 * peers.filter((r) => r.change > 0).length) / peers.length
      : undefined,
    quoteGap:
      a && b && anchor
        ? 100 *
          ((symbol.endsWith("IRT") ? a.price / b.price : b.price / a.price) /
            anchor.price -
            1)
        : undefined,
  };
}
async function snapshot(uid: number, symbol: string) {
  const profile = await users.profile(uid),
    work = await store.read(uid, symbol);
  return {
    status: "Connecting",
    ...markets.get(symbol),
    ...work,
    symbol,
    history: work?.history.map((n) => localize(n, profile.language)) ?? [],
    profile,
    showHelp: await users.needsHelp(uid),
    release: (await log.seen(uid)) !== version,
    depth:
      clock() - (books.get(symbol)?.time ?? 0) < 60
        ? books.get(symbol)
        : undefined,
    ...overview(symbol),
    ...(await bot.info(uid)),
  };
}
async function push(uid: number, symbol?: string) {
  for (const socket of io.sockets.sockets.values()) {
    if (socket.data.uid !== uid || (symbol && socket.data.symbol !== symbol))
      continue;
    if ((await users.verify(socket.data.key)) !== uid) socket.disconnect(true);
    else socket.emit("snapshot", await snapshot(uid, socket.data.symbol));
  }
}
io.use(async (socket, next) => {
  try {
    const key = sessionKey(socket.handshake.headers.cookie),
      uid = await users.verify(key);
    if (!uid || socket.handshake.auth?.uid !== uid)
      return next(Error("expired"));
    const symbol = socket.handshake.auth.symbol ?? initialPair;
    if (!available.includes(symbol)) await firstCatalog;
    if (!validSymbol(symbol) || !available.includes(symbol))
      return next(Error("market"));
    socket.data = { uid, key, symbol };
    next();
  } catch (e) {
    logFailure("Socket authentication", e);
    next(Error("unavailable"));
  }
});
io.on("connection", async (socket) => {
  try {
    const { uid, symbol } = socket.data;
    await store.add(uid, symbol);
    socket.emit("snapshot", await snapshot(uid, symbol));
    schedule(symbol);
  } catch (e) {
    logFailure("Socket initialization", e);
    socket.disconnect(true);
  }
});
async function revoke(cookie?: string) {
  const key = sessionKey(cookie);
  await users.revoke(key);
  for (const client of io.sockets.sockets.values())
    if (client.data.key === key) client.disconnect(true);
}
const attributes =
  "; Path=/; HttpOnly; SameSite=Strict" + (PUBLIC_ORIGIN ? "; Secure" : "");
for (const action of ["login", "signup"]) {
  api.post("/api/" + action, async (req, res) => {
    if (action === "signup" && process.env.ALLOW_SIGNUP === "false")
      return res.code(403).send({ error: "closed" });
    const result = await users.authenticate(req.body, action === "signup");
    if (!result) return res.code(400).send({ error: action });
    await revoke(req.headers.cookie);
    res.header(
      "Set-Cookie",
      "chita=" + result.token + attributes + "; Max-Age=604800",
    );
    return await users.profile(result.uid);
  });
}
api.post("/api/logout", async (req, res) => {
  await revoke(req.headers.cookie);
  res.header("Set-Cookie", "chita=" + attributes + "; Max-Age=0");
  return { ok: true };
});
api.get("/api/me", async (req) => await users.profile(who(req)));
api.get("/api/status", async (req, res) => {
  const symbol = (req.query as { symbol?: string }).symbol ?? initialPair;
  if (!available.includes(symbol))
    return res.code(400).send({ error: "market" });
  return snapshot(who(req), symbol);
});
api.post("/api/help-seen", async (req) => {
  const uid = who(req);
  await users.dismissHelp(uid);
  await push(uid);
  return { ok: true };
});
api.post("/api/language", async (req, res) => {
  const uid = who(req),
    language = (req.body as any)?.language;
  if (!isLanguage(language)) return res.code(400).send({ error: "language" });
  await db.query("UPDATE users SET language=$1 WHERE id=$2", language, uid);
  await push(uid);
  return await users.profile(uid);
});
api.post("/api/link", async (req, res) => {
  const url = await bot.link(who(req));
  return url ? { url } : res.code(409).send({ error: "botUnavailable" });
});
api.post("/api/unlink", async (req) => {
  await bot.unlink(who(req));
  return { ok: true };
});
const tests = new Map<number, number>();
api.post("/api/test", async (req, res) => {
  const uid = who(req);
  if (clock() - (tests.get(uid) ?? 0) < 10)
    return res.code(429).send({ error: "slow" });
  tests.set(uid, clock());
  return (await bot.send(
    uid,
    i18n((await users.profile(uid)).language).t("bot.test"),
  ))
    ? { ok: true }
    : res.code(502).send({ error: "sendFailed" });
});
api.post("/api/settings", async (req, res) => {
  const symbol = (req.body as any)?.symbol ?? initialPair;
  if (!validSymbol(symbol) || !available.includes(symbol))
    return res.code(400).send({ error: "market" });
  const uid = who(req);
  try {
    await db.transaction(async () => {
      await store.lock(uid, symbol);
      const work = (await store.read(uid, symbol)) ?? {
        settings: defaults(0),
        states: reset(),
        history: [],
        asOf: 0,
        lastReport: clock(),
      };
      const input = req.body as Settings;
      const settings = validate(
        input.mode === "Adaptive"
          ? {
              ...input,
              level: work.settings.level,
              support: work.settings.support,
            }
          : input,
      );
      const changed = (
        [
          "level",
          "support",
          "hours",
          "volume",
          "body",
          "mode",
          "alignment",
          "liquidity",
        ] as const
      ).some((k) => settings[k] !== work.settings[k]);
      const riskChanged =
        !isDeepStrictEqual(settings.position, work.settings.position) ||
        settings.warning !== work.settings.warning;
      await store.save(
        uid,
        symbol,
        {
          ...work,
          custom: true,
          settings,
          ...(riskChanged ? { resetRisk: true } : {}),
          ...(changed ? { states: reset(), asOf: 0 } : {}),
          lastReport: clock(),
        },
        true,
        [],
      );
      if (changed || !isDeepStrictEqual(settings.plan, work.settings.plan))
        await log.reset(uid, symbol, clock());
    });
    await push(uid, symbol);
    schedule(symbol);
    return { ok: true };
  } catch (e) {
    return res.code(400).send({ error: "invalidSettings" });
  }
});
let testing = false;
api.post("/api/backtest", async (req, res) => {
  const symbol = (req.body as any)?.symbol ?? initialPair;
  if (!validSymbol(symbol) || !available.includes(symbol))
    return res.code(400).send({ error: "market" });
  const work = await store.read(who(req), symbol),
    market = markets.get(symbol);
  if (!market) return res.code(409).send({ error: "waiting" });
  if (!work) return res.code(409).send({ error: "waiting" });
  const {
    mode = work.settings.mode ?? "Manual",
    stop = 0,
    target = 0,
    split = false,
    offset = 0,
    volume = work.settings.volume,
    body = work.settings.body,
    hours = work.settings.hours,
  } = (req.body ?? {}) as {
    mode: Mode;
    stop: number;
    target: number;
    split: boolean;
    offset: number;
    volume: number;
    body: number;
    hours: number;
  };
  const { days, hold, cost, side } = (req.body ?? {}) as {
    days: number;
    hold: number;
    cost: number;
    side: Side;
  };
  if (
    !Number.isInteger(days) ||
    days < 1 ||
    days > 90 ||
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset + days > 90 ||
    !modes.includes(mode) ||
    typeof split !== "boolean" ||
    ![stop, target].every((x) => Number.isFinite(x) && x >= 0 && x < 100) ||
    ![volume, body, hours].every(Number.isFinite) ||
    volume < 0.1 ||
    volume > 20 ||
    body < 0 ||
    body > 100 ||
    hours < 1 ||
    hours > 48 ||
    ![1, 4, 8, 12, 24, 48, 96, 168].includes(hold) ||
    !Number.isFinite(cost) ||
    cost < 0 ||
    cost > 5 ||
    !directions.includes(side)
  )
    return res.code(400).send({ error: "invalidTest" });
  if (
    testing ||
    !market.asOf ||
    clock() - market.asOf >= 45 ||
    !market.bars ||
    market.status !== "Live" ||
    !work.asOf
  )
    return res.code(409).send({ error: "waiting" });
  testing = true;
  try {
    const { support, level, alignment, liquidity } = work.settings;
    const settings: Options = {
      mode,
      volume,
      hours,
      body,
      level,
      support,
      alignment,
      liquidity,
    };
    const end = market.bars["15m"].at(-1)!.time + 900 - offset * 86400;
    const h = await extend(
      await journal.read(market.bars, symbol),
      end,
      days,
      symbol,
    );
    const result = await cpu.test(h, end, days, hold, cost, settings, side, {
      stop,
      target,
      split,
    });
    const { frame, funding = 0 } = req.body as any;
    if (frame !== undefined) {
      if (
        !horizons.includes(frame) ||
        !Number.isFinite(funding) ||
        funding < 0 ||
        funding > 10
      )
        return res.code(400).send({ error: "invalidTest" });
      result.comparison = await experiment({
        history: h,
        frame,
        plan: work.settings.plan ?? basic,
        cost,
        funding,
        side,
        start: end - days * 86400,
        end,
        hold,
      });
    }
    const { start, total, drawdown, winRate, sample, average, factor, reward } =
      result;
    await hub.saveTest(who(req), {
      time: clock(),
      symbol,
      side,
      days,
      hold,
      cost,
      config: settings,
      start,
      end,
      total,
      drawdown,
      winRate,
      stop,
      target,
      split,
      count: result.trades.length,
      sample,
      average,
      factor,
      reward,
    });
    return result;
  } catch (e) {
    return res.code(502).send({
      error: "noHistory",
    });
  } finally {
    testing = false;
  }
});
async function dispatch(uid: number, symbol: string, n: Notice) {
  if (
    !(await hub.record(
      uid,
      symbol,
      n,
      !!symbol && !!(await store.read(uid, symbol))?.settings.muted,
    ))
  ) {
    diagnostics.outcome(uid, "Skipped");
    return;
  }
  const lang = (await users.profile(uid)).language,
    v = localize(n, lang);
  for (const client of io.sockets.sockets.values())
    if (
      client.data.uid === uid &&
      (await users.verify(client.data.key)) === uid
    )
      client.emit("alert", { ...v, symbol });
  await send(
    uid,
    [
      symbol ? pair(symbol).label + " · " + decimal(n.price) : "",
      v.title,
      v.body,
      new Date(n.time * 1000).toISOString(),
      PUBLIC_ORIGIN
        ? PUBLIC_ORIGIN + (symbol ? "/market/" + symbol : "/dashboard")
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
}
function crossings(
  work: Workspace,
  price: number,
  time: number,
  body: string,
  fa: string,
) {
  const names = changes(work.settings, price, work.price, work.resetRisk, "fa");
  return crossingsByType(work.settings, price, work.price, work.resetRisk).map(
    ({ title, category }, i) => ({
      time,
      price,
      title,
      category,
      body,
      fa: { title: names[i], body: fa },
    }),
  );
}
async function evaluateUser(
  uid: number,
  symbol: string,
  work: Workspace,
  now: number,
  price: number,
  metrics: Record<Frame, Metrics>,
  areas: ReturnType<typeof zones>,
  analysis: Analysis["results"][number],
) {
  const s = work.settings,
    states = reset(),
    resume = analysis.resume;
  const context = nearby(metrics, areas, "en"),
    fa = nearby(metrics, areas, "fa");
  const notices: Notice[] = crossings(work, price, now, context, fa),
    out = [...notices];
  for (const side of directions) {
    const result = analysis[side];
    states[side] = result.state;
    for (const e of result.events) {
      const message = (lang: Language) => {
        const { t } = i18n(lang);
        return {
          title: t(side) + " · " + t(e.stage),
          body:
            description(side, e.stage, e.options ?? s, lang, symbol) +
            " " +
            t(`alert.${side}`),
        };
      };
      const n = {
        time: e.time,
        price: e.price,
        ...message("en"),
        fa: message("fa"),
      };
      notices.push(n);
      if (resume && now - e.time < 120) out.push(n);
    }
  }
  const studies = markets.get(symbol)?.studies;
  if (studies) {
    const fresh = await log.scan(uid, symbol, s, studies, price, now, resume);
    notices.push(...fresh);
    out.push(...fresh);
  }
  let lastReport = work.lastReport;
  if (s.summary && now - lastReport >= s.summary * 60) {
    const report = (lang: Language, body: string) => {
      const { t } = i18n(lang);
      return {
        title: t("alert.summary"),
        body:
          body +
          " " +
          t("alert.stages", {
            long: t(states.Long.stage),
            short: t(states.Short.stage),
          }),
      };
    };
    const n: Notice = {
      category: "report",
      time: now,
      price,
      ...report("en", context),
      fa: report("fa", fa),
    };
    notices.push(n);
    out.push(n);
    lastReport = now;
  }
  await store.save(
    uid,
    symbol,
    {
      custom: work.custom,
      settings: s,
      states,
      price,
      asOf: now,
      lastReport,
      history: work.history,
    },
    false,
    notices,
  );
  return out;
}

let stopping = false,
  discoveryBusy = false;
const running = new Set<string>();
async function needed() {
  return [
    ...new Set([
      ...(await store.monitored()),
      "BTCUSDT",
      "ETHUSDT",
      ...[...io.sockets.sockets.values()].map((s) => String(s.data.symbol)),
    ]),
  ].filter((s) => available.includes(s));
}
async function discover() {
  if (discoveryBusy) return;
  discoveryBusy = true;
  try {
    const raw = await request(new URL("https://apiv2.nobitex.ir/market/stats"));
    if (stopping || raw.status !== "ok" || !raw.stats) return;
    const found = catalog(raw.stats);
    if (!found.size) return;
    radar = rank(raw.stats, clock() - radarTime < 45 ? radar : []);
    radarTime = clock();
    if (
      Array.from(found.values()).filter(Boolean).length === available.length &&
      available.every((s) => found.get(s))
    )
      return;
    await store.refresh(found);
    available = await store.list();
    for (const s of io.sockets.sockets.values()) {
      s.emit("markets", available);
      if (!available.includes(s.data.symbol)) s.emit("unavailable");
    }
  } catch {
    if (!stopping) console.warn("Using saved market catalog");
  } finally {
    discoveryBusy = false;
  }
}
function schedule(symbol: string) {
  if (stopping || running.has(symbol) || !available.includes(symbol)) return;
  running.add(symbol);
  void update(symbol)
    .catch((e) => {
      if (stopping) return;
      diagnostics.phase(symbol, "Offline");
      logFailure("Market update", e);
      const reason =
        e instanceof Error && /^Nobitex HTTP [0-9]+$/.test(e.message)
          ? e.message
          : "Market data unavailable";
      markets.set(symbol, {
        ...markets.get(symbol),
        status: "Offline",
        reason,
      });
    })
    .finally(async () => {
      running.delete(symbol);
      if (!stopping)
        for (const uid of await participants(symbol)) await push(uid, symbol);
    })
    .catch((e) => logFailure("Market snapshot", e));
}
async function participants(symbol: string) {
  const ids = new Set(await store.subscribers(symbol));
  for (const socket of io.sockets.sockets.values())
    if (socket.data.symbol === symbol) ids.add(socket.data.uid);
  return [...ids];
}
async function update(symbol: string) {
  const now = clock() - 5;
  const batch = await data.collect(symbol, now);
  if (stopping || !available.includes(symbol)) return;
  diagnostics.phase(symbol, batch.bars ? "Saving" : "History", batch.health);
  const price = batch.price;
  if (!batch.bars || !price) {
    if (price && clock() - now < 45)
      for (const uid of await participants(symbol)) {
        const notices = await db.transaction(async () => {
          await store.lock(uid, symbol);
          const work = await store.read(uid, symbol);
          if (!work) return [];
          const items = crossings(
            work,
            price,
            now,
            i18n("en").t("alert.paused"),
            i18n("fa").t("alert.paused"),
          );
          await store.save(
            uid,
            symbol,
            {
              ...work,
              resetRisk: false,
              price,
            },
            false,
            items,
          );
          return items;
        });
        for (const item of notices) await dispatch(uid, symbol, item);
      }
    if (
      batch.problem instanceof Error &&
      /gap|incomplete|stale/i.test(batch.problem.message)
    )
      gaps++;
    throw batch.problem;
  }
  const { bars, forming } = batch;
  await journal.record(bars, symbol);
  diagnostics.phase(symbol, "Analysis");
  if (clock() - now >= 45) throw Error("Stale cycle");
  const ids = await participants(symbol);
  const existing = await Promise.all(ids.map((uid) => store.read(uid, symbol)));
  const strategies = ids.map((uid, i) => ({
    uid,
    states: existing[i]?.states ?? reset(),
    asOf: existing[i]?.asOf ?? 0,
    settings: existing[i]?.settings ?? defaults(price),
  }));
  // Initial levels depend on ATR. Seed on the worker before replaying a new market.
  const seed = existing.includes(undefined)
    ? await cpu.analyze({ symbol, bars, now, strategies: [] })
    : undefined;
  const initial = seed && zones(bars["1h"], price, seed.metrics["1h"].atr);
  if (initial)
    for (const [i, entry] of strategies.entries())
      if (!existing[i]) {
        const { mode, hours, volume, body } = await hub.prefs(entry.uid);
        entry.settings = {
          ...defaults(
            +(initial.above[0]?.value ?? price * 1.02).toPrecision(9),
          ),
          mode,
          hours,
          volume,
          body,
          support: +(initial.below[0]?.value ?? price * 0.98).toPrecision(9),
        };
      }
  const cached = markets.get(symbol);
  const unchanged =
    cached?.metrics &&
    frames.every((f) => cached.bars?.[f].at(-1)?.time === bars[f].at(-1)?.time);
  const boundary = Math.max(
    bars["1h"].at(-1)!.time + 3600,
    bars["15m"].at(-1)!.time + 900,
  );
  const started = performance.now();
  const { metrics, results, studies } =
    unchanged && strategies.every((s) => s.asOf >= boundary && s.asOf <= now)
      ? {
          metrics: cached.metrics!,
          studies: cached.studies,
          results: strategies.map(({ uid, states }) => ({
            uid,
            resume: true,
            Long: { state: states.Long, events: [] },
            Short: { state: states.Short, events: [] },
          })),
        }
      : await cpu.analyze({ symbol, bars, now, strategies });
  if (stopping || !available.includes(symbol)) return;
  if (clock() - now >= 45) throw Error("Stale cycle");
  if (!unchanged) analysisMs = performance.now() - started;
  const areas = initial ?? zones(bars["1h"], price, metrics["1h"].atr);
  markets.set(symbol, {
    price,
    bars,
    metrics,
    zones: areas,
    studies,
    context: ["BTCUSDT", "ETHUSDT"].flatMap((other) => {
      const peer = markets.get(other);
      if (
        other === symbol ||
        !peer?.bars ||
        peer.status !== "Live" ||
        now - peer.asOf! > 45 ||
        pair(symbol).quote !== "USDT"
      )
        return [];
      return [
        {
          symbol: other,
          frames: Object.fromEntries(
            horizons.map((f) => [
              f,
              relative(series(bars, f), series(peer.bars!, f)),
            ]),
          ),
        },
      ];
    }),
    forming,
    status: "Live",
    asOf: now,
  });
  diagnostics.phase(symbol, "Saving");
  for (const [i, analysis] of results.entries()) {
    const { uid } = analysis;
    const outgoing = await db.transaction(async () => {
      await store.lock(uid, symbol);
      // A settings POST may have completed while the worker was running.
      if (!isDeepStrictEqual(await store.read(uid, symbol), existing[i]))
        return [];
      const work = existing[i] ?? {
        settings: strategies[i].settings,
        states: reset(),
        history: [],
        asOf: 0,
        lastReport: now,
      };
      return evaluateUser(
        uid,
        symbol,
        work,
        now,
        price,
        metrics,
        areas,
        analysis,
      );
    });
    for (const item of outgoing) await dispatch(uid, symbol, item);
  }
  diagnostics.phase(symbol, "Running", { analysisAt: Date.now() });
}
async function tick() {
  await reports();
  const symbols = await needed();
  data.watch(symbols);
  for (const key of markets.keys())
    if (!symbols.includes(key)) markets.delete(key);
  for (const symbol of symbols) schedule(symbol);
}
const firstCatalog = discover();
await app.listen(Number(PORT), HOST);
void bot.poll();
diagnostics.start(async () => ({
  symbols: await needed(),
  online: [
    ...new Set<number>([...io.sockets.sockets.values()].map((s) => s.data.uid)),
  ],
  metrics: {
    ...traffic,
    gaps,
    failed,
    analysisMs,
    polling: bot.pollingStatus(),
  },
}));
const monitored = await store.monitored();
for (const uid of await store.ids(initialPair)) {
  if (quiet(await hub.prefs(uid), clock())) continue;
  for (const symbol of monitored) {
    const work = await store.read(uid, symbol, false);
    if ((symbol === initialPair || work?.custom) && work?.settings.startup) {
      await send(
        uid,
        i18n((await users.profile(uid)).language).t("bot.start"),
        false,
      );
      break;
    }
  }
}
function refresh() {
  void tick().catch((e) => logFailure("Market tick", e));
}
refresh();
async function scanMarket() {
  void discover();
  if (depthBusy || stopping) return;
  const viewed = [
    ...new Set(
      [...io.sockets.sockets.values()].map((s) => String(s.data.symbol)),
    ),
  ];
  const symbol = viewed
    .filter((s) => nowAge(s) > 25)
    .sort((a, b) => nowAge(b) - nowAge(a))[0];
  function nowAge(s: string) {
    return clock() - (books.get(s)?.time ?? 0);
  }
  if (!symbol || !available.includes(symbol) || running.size > 5) return;
  depthBusy = true;
  try {
    const raw = await request(
      new URL("https://apiv2.nobitex.ir/v3/orderbook/" + symbol),
    );
    const info = depth(raw, clock());
    if (info) books.set(symbol, info);
  } catch {
  } finally {
    depthBusy = false;
  }
}
const catalogTimer = setInterval(scanMarket, 10000),
  timer = setInterval(refresh, 10000);
async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  clearInterval(catalogTimer);
  diagnostics.stop();
  data.stop();
  bot.stop();
  io.engine.close();
  await cpu.stop();
  await app.close();
  await db.close();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
