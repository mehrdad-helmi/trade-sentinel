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
  directions,
  zones,
  type Side,
  type Settings,
  type Notice,
  type Dashboard,
} from "./model.ts";
import { changes } from "./alerts.ts";
import { archive, frames, fetchBars, extend } from "./market.ts";

import { accounts, sessionKey } from "./accounts.ts";
import { telegramBot } from "./telegram.ts";
import { localize, stages, direction, description, nearby } from "./locale.ts";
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
const db = new DatabaseSync("data/monitor.sqlite");
db.exec(
  "PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL",
);
const users = accounts(db);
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
const ids = () =>
  db
    .prepare("SELECT id FROM users")
    .all()
    .map((row) => Number(row.id));
const getState = db.prepare("SELECT state FROM users WHERE id=?");
function read(uid: number): Workspace | undefined {
  const raw = getState.get(uid)?.state;
  return raw ? JSON.parse(String(raw)) : undefined;
}
const put = db.prepare("UPDATE users SET state=? WHERE id=?");
function save(uid: number, next: Workspace) {
  put.run(JSON.stringify(next), uid);
}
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
const who = (req: { headers: { cookie?: string } }) =>
  users.verify(sessionKey(req.headers.cookie))!;
const attempts = new Map<string, number>();
setInterval(() => attempts.clear(), 60000).unref();
api.addHook("onRequest", async (req, res) => {
  res
    .header("Cache-Control", "no-store")
    .header("X-Frame-Options", "DENY")
    .header("Referrer-Policy", "no-referrer");
  if (
    !allowed(req.headers.host, req.headers.origin) ||
    (req.method === "POST" && req.headers["x-sentinel"] !== "local")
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
  if (!who(req)) return res.code(401).send({ error: "expired" });
});
const checkDb = db.prepare("SELECT 1 FROM users LIMIT 1");
api.get("/healthz", async () => {
  checkDb.get();
  return { ok: true, revision: process.env.REVISION ?? "local" };
});
app.useStaticAssets({ root: resolve("dist") });
const io = new Server(app.getHttpServer(), {
  allowRequest: (req, done) =>
    done(null, allowed(req.headers.host, req.headers.origin)),
});
let market: Partial<Dashboard> = { status: "Connecting" };
const bot = telegramBot(TELEGRAM_TOKEN, users, push);
function snapshot(uid: number) {
  const profile = users.profile(uid),
    work = read(uid);
  return {
    ...market,
    ...work,
    history: work?.history.map((n) => localize(n, profile.language)) ?? [],
    profile,
    ...bot.info(uid),
  };
}
function emit(uid: number, event: string, data: unknown) {
  for (const socket of io.sockets.sockets.values())
    if (socket.data.uid === uid) {
      if (users.verify(socket.data.key) !== uid) socket.disconnect(true);
      else socket.emit(event, data);
    }
}
function push(uid: number) {
  if ([...io.sockets.sockets.values()].some((s) => s.data.uid === uid))
    emit(uid, "snapshot", snapshot(uid));
}
io.use((socket, next) => {
  const key = sessionKey(socket.handshake.headers.cookie),
    uid = users.verify(key);
  if (!uid || socket.handshake.auth?.uid !== uid) return next(Error("expired"));
  socket.data = { uid, key };
  next();
});
io.on("connection", (socket) =>
  socket.emit("snapshot", snapshot(socket.data.uid)),
);
function revoke(cookie?: string) {
  const key = sessionKey(cookie);
  users.revoke(key);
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
    revoke(req.headers.cookie);
    res.header(
      "Set-Cookie",
      "sentinel=" + result.token + attributes + "; Max-Age=604800",
    );
    return users.profile(result.uid);
  });
}
api.post("/api/logout", async (req, res) => {
  revoke(req.headers.cookie);
  res.header("Set-Cookie", "sentinel=" + attributes + "; Max-Age=0");
  return { ok: true };
});
api.get("/api/me", async (req) => users.profile(who(req)));
api.get("/api/status", async (req) => snapshot(who(req)));
api.post("/api/language", async (req, res) => {
  const uid = who(req),
    language = (req.body as any)?.language;
  if (language !== "en" && language !== "fa")
    return res.code(400).send({ error: "language" });
  db.prepare("UPDATE users SET language=? WHERE id=?").run(language, uid);
  push(uid);
  return users.profile(uid);
});
api.post("/api/link", async (req, res) => {
  const url = bot.link(who(req));
  return url ? { url } : res.code(409).send({ error: "botUnavailable" });
});
api.post("/api/unlink", async (req) => {
  bot.unlink(who(req));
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
    users.profile(uid).language === "fa"
      ? "ترید سنتینل · پیام آزمایشی تلگرام"
      : "Trade Sentinel · Telegram connection test",
  ))
    ? { ok: true }
    : res.code(502).send({ error: "sendFailed" });
});
api.post("/api/settings", async (req, res) => {
  const uid = who(req),
    work = read(uid) ?? {
      settings: defaults(0),
      states: reset(),
      history: [],
      asOf: 0,
      lastReport: clock(),
    };
  try {
    const settings = validate(req.body as Settings);
    const changed = (
      ["level", "support", "hours", "volume", "body"] as const
    ).some((k) => settings[k] !== work.settings[k]);
    const riskChanged =
      JSON.stringify(settings.position) !==
        JSON.stringify(work.settings.position) ||
      settings.warning !== work.settings.warning;
    save(uid, {
      ...work,
      settings,
      ...(riskChanged ? { resetRisk: true } : {}),
      ...(changed ? { states: reset(), asOf: 0 } : {}),
      lastReport: clock(),
    });
    push(uid);
    return { ok: true };
  } catch (e) {
    return res.code(400).send({ error: "invalidSettings" });
  }
});
let testing = false;
api.post("/api/backtest", async (req, res) => {
  const work = read(who(req));
  if (!work) return res.code(409).send({ error: "waiting" });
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
    return res.code(400).send({ error: "invalidTest" });
  if (testing || !market.bars || market.status !== "Live" || !work.asOf)
    return res.code(409).send({ error: "waiting" });
  testing = true;
  try {
    const settings = work.settings,
      end = market.bars["15m"].at(-1)!.time + 900;
    const h = await extend(journal.read(market.bars), end, days);
    return backtest(h, end, days, hold, cost, settings, side);
  } catch (e) {
    return res.code(502).send({
      error: "noHistory",
    });
  } finally {
    testing = false;
  }
});
await app.listen(Number(PORT), HOST);
void bot.poll();
for (const uid of ids())
  if (read(uid)?.settings.startup)
    void bot.send(
      uid,
      users.profile(uid).language === "fa"
        ? "ترید سنتینل راه‌اندازی شد. در انتظار داده‌های جدید اتریوم به تتر."
        : "Trade Sentinel started · ETH/USDT. Waiting for fresh market data.",
    );
const cache = {} as History;
async function load(f: Frame, now: number) {
  const last = cache[f]?.at(-1);
  if (f !== "5m" && last && last.time + periods[f] > now) return;
  cache[f] = await fetchBars(f, now);
}
function dispatch(uid: number, n: Notice) {
  const lang = users.profile(uid).language,
    v = localize(n, lang);
  emit(uid, "alert", v);
  void bot.send(
    uid,
    [
      "ETH/USDT · " + n.price.toFixed(2),
      v.title,
      v.body,
      new Date(n.time * 1000).toISOString(),
    ].join("\n"),
  );
}
function crossings(
  work: Workspace,
  price: number,
  time: number,
  body: string,
  fa: string,
) {
  const names = changes(work.settings, price, work.price, work.resetRisk, true);
  return changes(work.settings, price, work.price, work.resetRisk).map(
    (title, i) => ({
      time,
      price,
      title,
      body,
      fa: { title: names[i], body: fa },
    }),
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

  const areas = zones(bars["1h"], price, metrics["1h"].atr);
  market = { price, bars, metrics, zones: areas, forming, status: "Live" };
  for (const uid of ids()) {
    const work = read(uid) ?? {
      settings: {
        ...defaults(+(areas.above[0]?.value ?? price * 1.02).toPrecision(9)),
        support: +(areas.below[0]?.value ?? price * 0.98).toPrecision(9),
      },
      states: reset(),
      history: [],
      asOf: 0,
      lastReport: now,
    };
    evaluateUser(uid, work, now, price, bars, metrics, areas);
  }
}
function evaluateUser(
  uid: number,
  work: Workspace,
  now: number,
  price: number,
  bars: History,
  metrics: Record<Frame, Metrics>,
  areas: ReturnType<typeof zones>,
) {
  const s = work.settings,
    resume = work.asOf > 0 && now >= work.asOf && now - work.asOf < 48 * 3600;
  const states = reset();
  const context = nearby(metrics, areas, "en"),
    fa = nearby(metrics, areas, "fa");
  const notices: Notice[] = crossings(work, price, now, context, fa),
    out = [...notices];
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
      const n = {
        time: e.time,
        price: e.price,
        title: side + " · " + e.stage,
        body:
          description(side, e.stage, s, "en") +
          (side === "Long"
            ? " A sustained rise hurts shorts."
            : " A sustained fall hurts longs."),
        fa: {
          title: direction(side) + " · " + stages[e.stage],
          body:
            description(side, e.stage, s, "fa") +
            (side === "Long"
              ? " ادامهٔ رشد قیمت به ضرر موقعیت شورت است."
              : " ادامهٔ افت قیمت به ضرر موقعیت لانگ است."),
        },
      };
      notices.push(n);
      if (resume && now - e.time < 120) out.push(n);
    }
  }
  let lastReport = work.lastReport;
  if (s.summary && now - lastReport >= s.summary * 60) {
    const n = {
      time: now,
      price,
      title: "Market summary",
      body:
        context +
        " Long " +
        states.Long.stage +
        " · Short " +
        states.Short.stage,
      fa: {
        title: "گزارش بازار",
        body:
          fa +
          " لانگ · " +
          stages[states.Long.stage] +
          "، شورت · " +
          stages[states.Short.stage],
      },
    };
    notices.push(n);
    out.push(n);
    lastReport = now;
  }
  save(uid, {
    settings: s,
    states,
    price,
    asOf: now,
    lastReport,
    history: [...notices.reverse(), ...work.history]
      .sort((a, b) => b.time - a.time)
      .slice(0, 100),
  });
  out.forEach((n) => dispatch(uid, n));
}
async function tick() {
  const now = clock() - 5;
  try {
    // Serialize exchange requests to avoid a burst when several candles roll over together.
    const results: PromiseSettledResult<void>[] = [];
    for (const frame of frames) {
      try {
        await load(frame, now);
        results.push({ status: "fulfilled", value: undefined });
      } catch (reason) {
        results.push({ status: "rejected", reason });
      }
    }
    // Keep price and proximity alerts working if a slower timeframe fails.
    if (
      results.some((result) => result.status === "rejected") &&
      results[frames.indexOf("5m")].status === "fulfilled"
    ) {
      const price = cache["5m"].at(-1)!.close;
      for (const uid of ids()) {
        const work = read(uid);
        if (!work) continue;
        const items = crossings(
          work,
          price,
          now,
          "Only price data is available. Trend checks are paused.",
          "فقط قیمت در دسترس است. بررسی روند متوقف شده است.",
        );
        save(uid, {
          ...work,
          resetRisk: false,
          price,
          history: [...items, ...work.history].slice(0, 100),
        });
        items.forEach((n) => dispatch(uid, n));
      }
    }
    for (const result of results)
      if (result.status === "rejected") throw result.reason;
    update(now);
  } catch (e) {
    const reason =
      e instanceof Error &&
      /^(Nobitex HTTP \d{3}|Incomplete history|Invalid candle or gap|Stale history)$/.test(
        e.message,
      )
        ? e.message
        : "Market data unavailable";
    if (market.status !== "Offline") console.warn(reason);
    market = { ...market, status: "Offline", reason };
  }
  for (const uid of ids()) push(uid);
  if (!stopping) timer = setTimeout(tick, 10000);
}
let stopping = false;
let timer: NodeJS.Timeout | undefined;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearTimeout(timer);
  bot.stop();
  io.engine.close();
  await app.close();
  db.close();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
void tick();
