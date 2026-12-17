import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from "@nestjs/platform-fastify";
import { Server } from "socket.io";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import {
  parse,
  periods,
  indicators,
  replay,
  rules,
  type History,
  type Frame,
  type Event,
  type State,
} from "./engine.ts";

const {
  LEVEL = "1500",
  TELEGRAM_TOKEN,
  TELEGRAM_CHAT_ID,
  HOST = "127.0.0.1",
  PORT = "3000",
} = process.env;
const config = rules(Number(LEVEL));
const telegram = !!(TELEGRAM_TOKEN && TELEGRAM_CHAT_ID);
mkdirSync("data", { recursive: true });
const db = new DatabaseSync("data/monitor.sqlite");
db.exec(
  "CREATE TABLE IF NOT EXISTS monitor(level REAL PRIMARY KEY, snapshot TEXT NOT NULL)",
);
type Snapshot = { state: State; events: Event[]; asOf: number };
const row = db
  .prepare("SELECT snapshot FROM monitor WHERE level=?")
  .get(config.level);
let saved: Snapshot | undefined = row
  ? JSON.parse(String(row.snapshot))
  : undefined;
const put = db.prepare("INSERT OR REPLACE INTO monitor VALUES (?,?)");
class MonitorModule {}
Module({})(MonitorModule);
const app = await NestFactory.create<NestFastifyApplication>(
  MonitorModule,
  new FastifyAdapter(),
);
app.useStaticAssets({ root: resolve("dist") });
const io = new Server(app.getHttpServer());
let payload: Record<string, unknown> = { status: "Connecting" };
io.on("connection", (socket) => socket.emit("snapshot", payload));
app
  .getHttpAdapter()
  .get("/api/status", (_req: unknown, res: any) => res.send(payload));
await app.listen(Number(PORT), HOST);
const cache = {} as History;
async function load(frame: Frame, now: number) {
  const step = periods[frame];
  const prev = cache[frame]?.at(-1);
  if (frame !== "5m" && prev && prev.time + step > now) return;
  const url = new URL("https://apiv2.nobitex.ir/market/udf/history");
  url.search = new URLSearchParams({
    symbol: "ETHUSDT",
    resolution: step === 86400 ? "D" : String(step / 60),
    countback: "360",
    to: String(now),
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(8500) });
  if (!response.ok) throw Error("Nobitex HTTP " + response.status);
  cache[frame] = parse(await response.json(), step, now);
}
async function notify(event: Event) {
  io.emit("alert", event);
  if (!telegram) return;
  try {
    const response = await fetch(
      "https://api.telegram.org/bot" + TELEGRAM_TOKEN + "/sendMessage",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: TELEGRAM_CHAT_ID,
          text:
            "ETH/USDT · " +
            event.stage +
            " · " +
            event.price +
            " USDT\nLevel " +
            LEVEL +
            " · " +
            new Date(event.time * 1000).toISOString(),
        }),
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) throw Error();
  } catch {
    console.warn("Telegram delivery failed");
    payload.deliveryError = true;
  }
}
const frames = Object.keys(periods) as Frame[];
async function tick() {
  const now = Math.floor(Date.now() / 1000) - 5;
  try {
    const results = await Promise.allSettled(frames.map((f) => load(f, now)));
    for (const result of results)
      if (result.status === "rejected") throw result.reason;
    const bars = Object.fromEntries(
      frames.map((f) => [
        f,
        cache[f].filter((c) => c.time + periods[f] <= now),
      ]),
    ) as History;
    const metrics = Object.fromEntries(
      frames.map((f) => [f, indicators(bars[f], periods[f])]),
    );
    const resume =
      saved && now >= saved.asOf && now - saved.asOf < 48 * 3600
        ? saved
        : undefined;
    const { state, events } = replay(
      bars,
      now,
      config.level,
      resume?.state,
      resume?.asOf,
    );
    const next = {
      state,
      asOf: now,
      events: [...events.reverse(), ...(resume?.events ?? [])].slice(0, 100),
    };
    put.run(config.level, JSON.stringify(next));
    saved = next;
    payload = {
      ...next,
      config,
      telegram,
      status: "Live",
      price: cache["5m"].at(-1)!.close,
      bars,
      metrics,
    };
    if (resume && events.length && now - events[0].time < 120)
      await notify(events[0]);
  } catch (e) {
    const reason = e instanceof Error ? e.message : "Market data unavailable";
    console.warn(reason);
    payload = { ...payload, status: "Offline", reason };
  }
  io.emit("snapshot", payload);
  setTimeout(tick, 10000);
}
void tick();
