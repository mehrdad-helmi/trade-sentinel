import { it, expect } from "vitest";
import { testDatabase } from "./database.ts";
import { changes } from "../src/alerts";
import { defaults, validate, pnl, distance, zones } from "../src/model";
import { archive } from "../src/market";
import { replay, type History, backtest } from "../src/engine";
const s = { ...defaults(100), prices: [100] };
const p = {
  side: "Short" as const,
  entry: 100,
  size: 2,
  margin: 50,
  leverage: 4,
  liquidation: 120,
};
it("uses actual size once and measures distance in the adverse direction", () => {
  expect(pnl(p, 110)).toBe(-20);
  expect(distance(p, 110)).toBeCloseTo(9.09);
  const long = { ...p, side: "Long" as const, liquidation: 80 };
  expect(pnl(long, 110)).toBe(20);
  expect(distance(long, 90)).toBeCloseTo(11.11);
});
it("checks price crossings independently and suppresses repeats", () => {
  expect(changes(s, 100, 99)).toHaveLength(1);
  expect(changes(s, 101, 100)).toHaveLength(0);
  expect(changes(s, 99, 101)).toHaveLength(1);
  expect(changes(s, 101)).toEqual([]);
});
it("warns on entry into the risk band and again at the actual boundary", () => {
  const settings = { ...s, position: p };
  expect(changes(settings, 115, 110)[0]).toMatch(/warning/);
  expect(changes(settings, 116, 115)).toHaveLength(0);
  expect(changes(settings, 121, 116)[0]).toMatch(/reached/);
  expect(changes(settings, 116)).toHaveLength(1);
});
it("validates local settings and drops unrecognized data", () => {
  expect(() =>
    validate({ ...s, position: { ...p, liquidation: 90 } }),
  ).toThrow();
  expect(() => validate({ ...s, volume: NaN })).toThrow();
  expect(validate({ ...s, prices: [8, 8, 7] }).prices).toEqual([8, 7]);
});
const series = (count: number, step: number) =>
  Array.from({ length: count }, (_, i) => ({
    time: i * step,
    open: 100,
    close: 100 + (i % 2),
    low: 99,
    high: 102,
    volume: 10,
  }));
it("mirrors a break down for shorts without leaking open candles", () => {
  const hourly = series(100, 3600);
  hourly.push({
    time: 360000,
    open: 100,
    close: 90,
    low: 89,
    high: 101,
    volume: 21,
  });
  const h = { "1h": hourly, "15m": [] } as unknown as History;
  expect(replay(h, 363599, 100, undefined, 0, "Short", s).events).toEqual([]);
  expect(
    replay(h, 363600, 100, undefined, 0, "Short", s).events[0],
  ).toMatchObject({ stage: "Breakout", price: 90 });
  expect(
    replay(h, 363600, 100, undefined, 0, "Short", { ...s, volume: 3 }).events,
  ).toEqual([]);
});
it("uses confirmed nearby turns only", () => {
  const bars = series(12, 3600);
  bars[3].low = 91;
  bars[8].high = 110;
  bars[11].high = 160;
  expect(zones(bars, 100, 2)).toEqual({
    below: [{ value: 91, hits: 1 }],
    above: [{ value: 110, hits: 1 }],
  });
});
it("restores contiguous history across restarts without fabricating missing bars", async () => {
  const db = await testDatabase();
  const h = { "1h": series(150, 3600), "15m": series(600, 900) } as History;
  await archive(db).record(h);
  const saved = await archive(db).read({ ...h, "15m": h["15m"].slice(100) });
  expect(saved["15m"]).toHaveLength(600);
  await db.query("DELETE FROM candles WHERE frame='15m' AND time=89100");
  expect(
    (await archive(db).read({ ...h, "15m": h["15m"].slice(100) }))["15m"],
  ).toHaveLength(500);
});
it("truncates to available data and gives no win rate with no signals", () => {
  const h = { "1h": series(150, 3600), "15m": series(600, 900) } as History;
  const result = backtest(h, 540000, 14, 4, 0.2, s, "Long");
  expect(result.start).toBe(216000);
  expect(result.winRate).toBeNull();
});
it("still sends price crossings after a position edit", () => {
  const notices = changes({ ...s, position: p, prices: [112] }, 115, 110, true);
  expect(notices).toHaveLength(2);
});
