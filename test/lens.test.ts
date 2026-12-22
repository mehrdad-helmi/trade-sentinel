import { testDatabase } from "./database.ts";
import { expect, it } from "vitest";
import { accounts } from "../src/accounts";
import { book } from "../src/logbook";
import { study } from "../src/studies";
import { decision } from "../src/decisions";
import {
  basic,
  relative,
  version,
  plan,
  weeks,
  outcome,
  horizons,
  clocks,
} from "../src/lens";
import { strategy, defaults } from "../src/model";
import { rank, depth } from "../src/radar";
import { compare, measures } from "../src/research";
import type { History } from "../src/engine";
const time = Date.UTC(2026, 0, 5) / 1000;
const bars = (n = 100, step = 3600) =>
  Array.from({ length: n }, (_, i) => {
    const close = 100 + Math.cos(i * 0.8) * 4 + i * 0.03;
    return {
      time: time + i * step,
      open: close - 0.5,
      close,
      high: close + 2,
      low: close - 1,
      volume: 10 + (i % 6),
    };
  });
it("never includes partial or gapped weeks", () => {
  const b = bars(20, 86400);
  expect(weeks(b)).toHaveLength(2);
  expect(weeks(b)[0]).toMatchObject({
    open: b[0].open,
    close: b[6].close,
    volume: 85,
  });
  b.splice(2, 1);
  expect(weeks(b)).toHaveLength(1);
});
it("does not fall back to manual settings when adaptive inputs are short or edited", () => {
  const opt = { ...defaults(200), mode: "Adaptive" as const };
  expect(() => strategy(opt, bars(24))).toThrow();
  expect(strategy(opt, bars())).toEqual(
    strategy({ ...opt, level: 500, support: 300 }, bars()),
  );
});
it("excludes future daily candles and records unavailable averages explicitly", () => {
  const b = bars(),
    d = bars(40, 86400),
    s = study(b, "1h", d)!;
  d[5].high = 2000;
  expect(study(b, "1h", d)).toEqual(s);
  expect(s.stats.EMA200).toBeNull();
  expect(s.above.length).toBeLessThanOrEqual(3);
  expect(s.below.every((z) => z.high < s.price)).toBe(true);
  expect(
    decision(s, { "1h": s }, "Long", { ...basic, methods: [] }).ready,
  ).toBe(false);
});
it("bounds advanced input, matches only synchronized peers and respects partial exit cost", () => {
  expect(() => plan({ ...basic, frames: [] })).toThrow();
  expect(() => plan({ ...basic, fee: -1 })).toThrow();
  expect(relative(bars(), bars())?.correlation).toBeCloseTo(1);
  expect(relative(bars(), bars(60))).toBeUndefined();
  for (const side of ["Long", "Short"] as const) {
    const p = {
      side,
      margin: 50,
      entry: 100,
      liquidation: 50,
      leverage: 2,
      size: 1,
    };
    const c = { ...basic, fee: 0.1, carry: 1 };
    const v = outcome(p, 120, c, 0.25);
    expect(v.net).toBeCloseTo(outcome(p, 120, c).net * 0.25);
    expect(outcome(p, v.even, c).net).toBeCloseTo(0);
  }
});
it("persists release dismissal and paper entries per user without duplicates", async () => {
  const db = await testDatabase();
  accounts(db);
  await db.query("INSERT INTO users(id) VALUES(1),(2)");
  const a = book(db);
  await a.dismiss(1, version);
  expect(await book(db).seen(1)).toBe(version);
  expect(await a.seen(2)).toBeUndefined();
  const s = study(bars(), "1h", [])!,
    settings = {
      ...defaults(100),
      plan: { ...basic, alerts: ["shock" as const] },
    };
  const scan = (x: typeof s) =>
    a.scan(1, "ETHUSDT", settings, { "1h": x }, x.price, x.time, true);
  expect(await scan({ ...s, shock: false })).toHaveLength(0);
  expect(await scan({ ...s, shock: true })).toHaveLength(1);
  expect(await scan({ ...s, shock: true })).toHaveLength(0);
  expect(
    (await a.recent(1, "ETHUSDT")).filter((v) => v.side === "Long"),
  ).toHaveLength(1);
  expect(await a.recent(2, "ETHUSDT")).toHaveLength(0);
  await a.reset(1, "ETHUSDT", s.time + 100);
  expect(
    (await a.recent(1, "ETHUSDT")).every((r) => r.result === "cancel"),
  ).toBe(true);
});
it("normalizes rials, excludes closed pairs and samples depth", () => {
  const stats = {
    latest: "1500",
    dayLow: "1300",
    dayHigh: 1600,
    volumeDst: 10000,
    dayChange: -3,
  };
  expect(
    rank({ "x-rls": stats, "y-usdt": { ...stats, isClosed: true } }, []),
  ).toMatchObject([{ symbol: "XIRT", price: 150, volume: 1000 }]);
  expect(depth({ asks: [[101, 1]], bids: [[100, 3]] }, time)).toMatchObject({
    spread: 1,
    imbalance: 50,
  });
});
it("runs a bounded causal replay and deterministic drawdown bootstrap", () => {
  const history = Object.fromEntries(
    horizons.slice(0, 5).map((f) => [f, bars(80, clocks[f])]),
  ) as History;
  const config = {
    history,
    plan: basic,
    frame: "1h" as const,
    start: time,
    end: time + 72 * 3600,
    side: "Long" as const,
    cost: 0.1,
    funding: 0,
    hold: 4,
  };
  const out = compare(config)!;
  expect(out.walk).toHaveLength(3);
  expect(out.results).toHaveLength(11);
  history["1h"][75].high = 1e8;
  expect(compare(config)).toEqual(out);
  const v = Array.from({ length: 12 }, (_, i) => ({
    net: i % 2 ? 1 : -2,
    start: i,
    end: i + 1,
    mae: -3,
    mfe: 2,
    regime: "flat",
  }));
  expect(measures(v, 1000)).toEqual(measures(v, 1000));
  expect(measures(v, 1000).expectancy).toBe(-0.5);
});
