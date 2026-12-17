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
  periods,
  indicators,
  replay,
  backtest,
  type History,
  type State,
  type Frame,
  type Metrics,
} from "./engine.ts";
import {
  defaults,
  validate,
  explain,
  reading,
  directions,
  zones,
  type Side,
  type Settings,
  type Notice,
  type Dashboard,
} from "./model.ts";
import { changes } from "./alerts.ts";
import { archive, frames, fetchBars, extend } from "./market.ts";

const {
  LEVEL = "1500",
  TELEGRAM_TOKEN,
  TELEGRAM_CHAT_ID,
  HOST = "127.0.0.1",
  PORT = "3000",
} = process.env;
const telegram = !!(TELEGRAM_TOKEN && TELEGRAM_CHAT_ID);
const clock = () => Math.floor(Date.now() / 1000);
mkdirSync("data", { recursive: true });
const db = new DatabaseSync("data/monitor.sqlite");
db.exec(
  "CREATE TABLE IF NOT EXISTS workspace(id INTEGER PRIMARY KEY, json TEXT NOT NULL)",
);
const journal = archive(db);
type Workspace = {
  settings: Settings;
  states: Record<Side, State>;
  history: Notice[];
  asOf: number;
  price?: number;
  resetRisk?: boolean;
  lastReport: number;
};
const reset = (): Record<Side, State> => ({
  Long: { stage: "Watching" },
  Short: { stage: "Watching" },
});
const row = db.prepare("SELECT json FROM workspace WHERE id=1").get();
let work: Workspace = row
  ? JSON.parse(String(row.json))
  : {
      settings: validate(defaults(Number(LEVEL))),
      states: reset(),
      history: [],
      asOf: 0,
      lastReport: clock(),
    };
const put = db.prepare("INSERT OR REPLACE INTO workspace VALUES(1,?)");
function save(next: Workspace) {
  put.run(JSON.stringify(next));
  work = next;
}
class MonitorModule {}
Module({})(MonitorModule);
const adapter = new FastifyAdapter();
const app = await NestFactory.create<NestFastifyApplication>(
  MonitorModule,
  adapter,
);
const api = adapter.getInstance();
const allowed = (host?: string, origin?: string) =>
  !!host &&
  /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) &&
  (!origin || origin === "http://" + host || origin === "https://" + host);
api.addHook("onRequest", async (req, res) => {
  res.header("Cache-Control", "no-store").header("X-Frame-Options", "DENY");
  if (
    !allowed(req.headers.host, req.headers.origin) ||
    (req.method === "POST" && req.headers["x-sentinel"] !== "local")
  )
    return res.code(403).send({ error: "Use localhost" });
});
app.useStaticAssets({ root: resolve("dist") });
const io = new Server(app.getHttpServer(), {
  allowRequest: (req, done) =>
    done(null, allowed(req.headers.host, req.headers.origin)),
});
let market: Partial<Dashboard> = { status: "Connecting" },
  delivery = telegram ? "Configured" : "Off";
const snapshot = () => ({
  ...work,
  ...market,
  asOf: work.asOf,
  telegram,
  delivery,
});
const push = () => io.emit("snapshot", snapshot());
io.on("connection", (s) => s.emit("snapshot", snapshot()));
api.get("/api/status", async () => snapshot());
let queue = Promise.resolve();
function send(text: string) {
  if (!telegram) return Promise.resolve(false);
  const result = queue.then(async () => {
    let ok = false;
    try {
      const res = await fetch(
        "https://api.telegram.org/bot" + TELEGRAM_TOKEN + "/sendMessage",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text }),
          signal: AbortSignal.timeout(7000),
        },
      );
      ok = res.ok && (await res.json()).ok === true;
    } catch {}
    delivery = ok ? "Sent" : "Failed";
    if (!ok)
      console.warn(
        "Telegram delivery failed. Check bot credentials, chat and network.",
      );
    push();
    return ok;
  });
  queue = result.then(() => {});
  return result;
}
let lastTest = 0;
api.post("/api/test", async (_, res) => {
  if (!telegram)
    return res.code(400).send({
      error: "Set both Telegram values in .env and recreate the container.",
    });
  if (clock() - lastTest < 10)
    return res
      .code(429)
      .send({ error: "Wait 10 seconds before testing again." });
  lastTest = clock();
  return (await send("Trade Sentinel · Telegram connection test"))
    ? { ok: true }
    : res.code(502).send({
        error:
          "Message failed. Check the token, chat ID, bot access and network.",
      });
});
api.post("/api/settings", async (req, res) => {
  try {
    const settings = validate(req.body as Settings);
    const changed = (
      ["level", "support", "hours", "volume", "body"] as const
    ).some((k) => settings[k] !== work.settings[k]);
    const riskChanged =
      JSON.stringify(settings.position) !==
        JSON.stringify(work.settings.position) ||
      settings.warning !== work.settings.warning;
    save({
      ...work,
      settings,
      ...(riskChanged ? { resetRisk: true } : {}),
      ...(changed ? { states: reset(), asOf: 0 } : {}),
      lastReport: clock(),
    });
    push();
    return { ok: true };
  } catch (e) {
    return res
      .code(400)
      .send({ error: e instanceof Error ? e.message : "Invalid settings" });
  }
});
let testing = false;
api.post("/api/backtest", async (req, res) => {
  const { days, hold, cost, side } = (req.body ?? {}) as {
    days: number;
    hold: number;
    cost: number;
    side: Side;
  };
  if (
    ![3, 7, 14].includes(days) ||
    ![1, 4, 8, 12, 24].includes(hold) ||
    !Number.isFinite(cost) ||
    cost < 0 ||
    cost > 5 ||
    !directions.includes(side)
  )
    return res.code(400).send({ error: "Invalid test parameters" });
  if (testing || !market.bars || market.status !== "Live" || !work.asOf)
    return res
      .code(409)
      .send({ error: "Wait for live data or the current test to finish." });
  testing = true;
  try {
    const settings = work.settings,
      end = market.bars["15m"].at(-1)!.time + 900;
    const h = await extend(journal.read(market.bars), end, days);
    return backtest(h, end, days, hold, cost, settings, side);
  } catch (e) {
    return res.code(502).send({
      error:
        "History unavailable. " +
        (e instanceof Error ? e.message : "Try again."),
    });
  } finally {
    testing = false;
  }
});
await app.listen(Number(PORT), HOST);
if (telegram && work.settings.startup)
  void send(
    "Trade Sentinel started · ETH/USDT. Waiting for fresh market data.",
  );
const cache = {} as History;
async function load(f: Frame, now: number) {
  const last = cache[f]?.at(-1);
  if (f !== "5m" && last && last.time + periods[f] > now) return;
  cache[f] = await fetchBars(f, now);
}
function dispatch(n: Notice) {
  io.emit("alert", n);
  void send(
    "ETH/USDT · " +
      n.price.toFixed(2) +
      "\n" +
      n.title +
      "\n" +
      n.body +
      "\n" +
      new Date(n.time * 1000).toISOString(),
  );
}
function update(now: number) {
  const bars = {} as History,
    metrics = {} as Record<Frame, Metrics>,
    forming: Dashboard["forming"] = {};
  const latest = cache["5m"].at(-1)!,
    price = latest.close;
  for (const f of frames) {
    const step = periods[f];
    bars[f] = cache[f].filter((b) => b.time + step <= now);
    metrics[f] = indicators(bars[f], step);
    const time = bars[f].at(-1)!.time + step;
    const partial = cache["5m"].filter((b) => b.time >= time);
    if (partial[0]?.time === time && latest.time < time + step)
      forming[f] = {
        time,
        open: partial[0].open,
        high: Math.max(...partial.map((b) => b.high)),
        low: Math.min(...partial.map((b) => b.low)),
        close: price,
        volume: partial.reduce((n, b) => n + b.volume, 0),
      };
  }
  journal.record(bars);
  const s = work.settings,
    resume = work.asOf > 0 && now >= work.asOf && now - work.asOf < 48 * 3600;
  const states = reset(),
    notices: Notice[] = [],
    out: Notice[] = [];
  const add = (
    title: string,
    body: string,
    time = now,
    value = price,
    deliver = true,
  ) => {
    const n = { title, body, time, price: value };
    notices.push(n);
    if (deliver) out.push(n);
  };
  const areas = zones(bars["1h"], price, metrics["1h"].atr);
  const context =
    reading(metrics) +
    " Nearby floor " +
    (areas.below[0]?.value.toFixed(2) ?? "unknown") +
    ", ceiling " +
    (areas.above[0]?.value.toFixed(2) ?? "unknown") +
    ".";
  for (const title of changes(s, price, work.price, work.resetRisk))
    add(title, context);
  for (const side of directions) {
    const result = replay(
      bars,
      now,
      s.level,
      resume ? work.states[side] : undefined,
      resume ? work.asOf : undefined,
      side,
      s,
    );
    states[side] = result.state;
    for (const e of result.events) {
      const fresh = resume && now - e.time < 120;
      add(
        side + " · " + e.stage,
        explain(side, e.stage, s) +
          (fresh
            ? " " +
              (side === "Long"
                ? "A sustained rise hurts shorts."
                : "A sustained fall hurts longs.")
            : ""),
        e.time,
        e.price,
        fresh,
      );
    }
  }
  let lastReport = work.lastReport;
  if (s.summary && now - lastReport >= s.summary * 60) {
    add(
      "Market summary",
      context + " Long " + states.Long.stage + " · Short " + states.Short.stage,
    );
    lastReport = now;
  }
  save({
    settings: s,
    states,
    price,
    asOf: now,
    lastReport,
    history: [...notices.reverse(), ...work.history]
      .sort((a, b) => b.time - a.time)
      .slice(0, 100),
  });
  market = { price, bars, metrics, zones: areas, forming, status: "Live" };
  out.forEach(dispatch);
}
async function tick() {
  const now = clock() - 5;
  try {
    const results = await Promise.allSettled(frames.map((f) => load(f, now)));
    // Keep price and proximity alerts working if a slower timeframe fails.
    if (
      results.some((result) => result.status === "rejected") &&
      results[frames.indexOf("5m")].status === "fulfilled"
    ) {
      const price = cache["5m"].at(-1)!.close;
      const items = changes(
        work.settings,
        price,
        work.price,
        work.resetRisk,
      ).map((title) => ({
        title,
        price,
        time: now,
        body: "Only the price feed is available. Trend checks are paused.",
      }));
      save({
        resetRisk: false,
        ...work,
        price,
        history: [...items, ...work.history].slice(0, 100),
      });
      items.forEach(dispatch);
    }
    for (const result of results)
      if (result.status === "rejected") throw result.reason;
    update(now);
  } catch (e) {
    const reason = e instanceof Error ? e.message : "Market data unavailable";
    if (market.status !== "Offline") console.warn(reason);
    market = { ...market, status: "Offline", reason };
  }
  push();
  setTimeout(tick, 10000);
}
void tick();
