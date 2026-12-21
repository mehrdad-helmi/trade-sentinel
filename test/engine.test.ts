import { expect, it } from "vitest";
import { defaults } from "../src/model.ts";
import {
  evaluate,
  rules,
  parse,
  replay,
  indicators,
  type Bar,
  type Metrics,
  type History,
  type State,
} from "../src/engine.ts";
const r = rules(1500);
const m = {
  body: 0.75,
  relative: 2,
  hist: 1,
  rsi: 60,
  ema20: 1490,
  divergence: false,
} as Metrics;
function bar(time: number, close = 1500, low = 1498, volume = 10): Bar {
  return { time, close, open: close - 1, high: close + 1, low, volume };
}
const watch: State = { stage: "Watching" };
const hourly = [bar(0), bar(3600, 1515)];
const breakout = evaluate(watch, hourly, "1h", m, r);
it("requires fresh crossing, strong volume and body", () => {
  expect(breakout.stage).toBe("Breakout");
  for (const weak of [{ body: 0.4 }, { relative: 1 }])
    expect(evaluate(watch, hourly, "1h", { ...m, ...weak }, r)).toEqual(watch);
  expect(evaluate(watch, [bar(0, 1510), hourly[1]], "1h", m, r)).toEqual(watch);
});
it("rejects same-close retest and confirms only after a higher pivot", () => {
  const bars = [bar(5400, 1514), bar(6300, 1502, 1499, 4)];
  expect(evaluate(breakout, bars, "15m", m, r)).toEqual(breakout);
  let s = breakout;
  for (const b of [
    bar(7200, 1501, 1498, 2),
    bar(8100, 1510, 1504),
    bar(9000, 1506, 1502, 4),
  ]) {
    bars.push(b);
    s = evaluate(s, bars, "15m", m, r);
    expect(s.stage).toBe("Retest");
  }
  bars.push(bar(9900, 1514, 1505));
  expect(evaluate(s, bars, "15m", { ...m, divergence: true }, r).stage).toBe(
    "Retest",
  );
  // The fourth 15m close is exactly one hour after the breakout.
  expect(
    evaluate(s, bars, "15m", m, r, { ...defaults(r.level), hours: 1 }).stage,
  ).toBe("Expired");
  expect(
    evaluate(s, bars, "15m", m, r, { ...defaults(r.level), hours: 1.25 }).stage,
  ).toBe("Confirmed");
  expect(evaluate(s, bars, "15m", m, r).stage).toBe("Confirmed");
});
it("invalidates on hourly close and expires after twelve hours", () => {
  expect(
    evaluate(breakout, [bar(0), bar(7200, 1488, 1480)], "1h", m, r).stage,
  ).toBe("Invalidated");
  expect(evaluate(breakout, [bar(0), bar(50400)], "15m", m, r).stage).toBe(
    "Expired",
  );
});
const series = Array.from({ length: 300 }, (_, i) =>
  bar(i * 3600, 1500 + (i % 2)),
);
it("computes indicators from candles", () => {
  const x = indicators(series, 3600);
  expect(x.ema200).toBeCloseTo(1500.5, 1);
  expect(x.relative).toBe(1);
  expect(x.rsi).toBeGreaterThan(50);
});
it("ignores an open bar and does not repeat on recovery", () => {
  const h = {
    "1h": [...series, { ...bar(300 * 3600, 1515, 1499, 50), open: 1500 }],
    "15m": [],
  } as unknown as History;
  const time = 301 * 3600;
  expect(replay(h, time - 1, 1500).events).toHaveLength(0);
  const first = replay(h, time, 1500);
  expect(first.events).toHaveLength(1);
  expect(replay(h, time + 30, 1500, first.state, time).events).toHaveLength(0);
});
it("blocks stale, gapped and malformed data", () => {
  const raw = {
    s: "ok",
    t: series.map((b) => b.time),
    o: series.map((b) => b.open),
    h: series.map((b) => b.high),
    l: series.map((b) => b.low),
    c: series.map((b) => b.close),
    v: series.map((b) => b.volume),
  };
  expect(parse(raw, 3600, 300 * 3600)).toEqual(series);
  expect(() => parse(raw, 3600, 301 * 3600)).toThrow();
  expect(() => parse({ ...raw, c: [] }, 3600, 300 * 3600)).toThrow();
  raw.t[2]++;
  expect(() => parse(raw, 3600, 300 * 3600)).toThrow();
});

it("needs two recent pivots before checking divergence", () => {
  const bars = Array.from({ length: 240 }, (_, k) => {
    const close = 100 + Math.sin(k / 5);
    return {
      time: k * 300,
      open: close,
      close,
      high: close + 1,
      low: close - 1,
      volume: 10,
    };
  });
  // A single isolated high and low in the final 40 candles.
  for (const bar of bars.slice(-40)) {
    bar.high = 102;
    bar.low = 98;
  }
  bars[221].high = 105;
  bars[226].low = 95;
  expect(indicators(bars, 300)).toMatchObject({
    bullish: false,
    divergence: false,
  });
});

it("retains the invalidating hourly close after recovery until a new qualified breakout", () => {
  const end = 301 * 3600;
  const h = {
    "1h": [
      ...series,
      bar(end - 3600, 1460, 1459),
      bar(end, 1473.95, 1472),
      { ...bar(end + 3600, 1490, 1473, 50), open: 1474 },
    ],
    "15m": [],
  } as unknown as History;
  const initial: State = { stage: "Breakout", started: end - 3600 };
  const run = (time: number) => replay(h, time, 1473.36, initial, end - 3600);
  expect(run(end - 1).state).toEqual(initial);
  const hit = run(end);
  expect(hit.state.invalidation).toMatchObject({
    time: end,
    price: 1460,
    level: 1473.36,
  });
  expect(hit.state.invalidation?.stop).toBeCloseTo(1463.54, 2);
  expect(run(end + 3600).state).toEqual(hit.state);
  expect(run(end + 7200).state).toEqual({
    stage: "Breakout",
    started: end + 7200,
  });
});
it("stores positive short prices and the actual locked adaptive threshold", () => {
  const end = 301 * 3600;
  const h = {
    "1h": [...series, bar(end - 3600, 1520, 1519), bar(end, 1502, 1501)],
    "15m": [],
  } as unknown as History;
  const locked = {
    ...defaults(1600),
    mode: "Adaptive" as const,
    support: 1500,
    band: 5,
  };
  const result = replay(
    h,
    end + 3600,
    1600,
    { stage: "Retest", started: end - 3600, locked },
    end - 3600,
    "Short",
    locked,
  );
  expect(result.state.invalidation).toEqual({
    time: end,
    price: 1520,
    stop: 1510,
    level: 1500,
  });
});

it("keeps the confirmed stop when the next setup has a different reference", () => {
  const end = 301 * 3600;
  const h = {
    "1h": [...series, bar(end - 3600, 1460, 1459)],
    "15m": [],
  } as unknown as History;
  const state: State = {
    stage: "Confirmed",
    locked: { ...defaults(1473.36), mode: "Adaptive" },
  };
  const result = replay(h, end, 1300, state, end - 3600);
  expect(result.state.invalidation).toMatchObject({
    level: 1473.36,
    price: 1460,
    time: end,
  });
  expect(result.state.invalidation?.stop).toBeCloseTo(1463.54, 2);
});
