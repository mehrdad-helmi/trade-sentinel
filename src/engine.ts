import { turnover } from "./model.ts";
import { strategy } from "./model.ts";
import {
  sign,
  levels,
  defaults,
  type Options,
  type Side,
  type Result,
  type Simulation,
} from "./model.ts";
import ta from "technicalindicators";
export const periods = {
  "5m": 300,
  "15m": 900,
  "1h": 3600,
  "4h": 14400,
  "1d": 86400,
};
export type Frame = keyof typeof periods;
export type Bar = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};
export type History = Record<Frame, Bar[]>;
export function parse(
  raw: any,
  step: number,
  now: number,
  minimum = 215,
): Bar[] {
  const keys = ["t", "o", "h", "l", "c", "v"];
  if (
    raw.s !== "ok" ||
    !keys.every(
      (k) => Array.isArray(raw[k]) && raw[k].length === raw.t.length,
    ) ||
    raw.t.length < minimum
  )
    throw Error("Incomplete history");
  const bars: Bar[] = raw.t.map((time: number, i: number) => {
    const [t, o, h, l, c, v] = keys.map((k) => raw[k][i]);
    if (
      ![t, o, h, l, c, v].every(Number.isFinite) ||
      l <= 0 ||
      v < 0 ||
      h < Math.max(o, c) ||
      l > Math.min(o, c) ||
      t > now ||
      (i && t - raw.t[i - 1] !== step)
    )
      throw Error("Invalid candle or gap");
    return { time, open: o, high: h, low: l, close: c, volume: v };
  });
  if (bars.at(-1)!.time + step + 45 < now) throw Error("Stale history");
  return bars;
}
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export function indicators(bars: Bar[], seconds: number) {
  const values = bars.map((b) => b.close),
    high = bars.map((b) => b.high),
    low = bars.map((b) => b.low);
  const ema = (period: number) => ta.EMA.calculate({ period, values }).at(-1)!;
  const rsi = ta.RSI.calculate({ values, period: 14 });
  const macd = ta.MACD.calculate({
    values,
    fastPeriod: 12,
    slowPeriod: 26,
    signalPeriod: 9,
    SimpleMAOscillator: false,
    SimpleMASignal: false,
  }).at(-1)!;
  const bb = ta.BollingerBands.calculate({ period: 20, stdDev: 2, values }).at(
    -1,
  )!;
  const last = bars.at(-1)!,
    day = (b: Bar) => Math.floor((b.time + 12600) / 86400);
  const session = bars.filter((b) => day(b) === day(last)),
    vol = session.reduce((n, b) => n + b.volume, 0);
  const swings = bars.slice(-50),
    top = Math.max(...swings.map((b) => b.high)),
    bottom = Math.min(...swings.map((b) => b.low));
  const peaks = bars
    .map((b, i) =>
      i > 0 &&
      i < bars.length - 1 &&
      b.high > bars[i - 1].high &&
      b.high > bars[i + 1].high
        ? i
        : -1,
    )
    .filter((i) => i >= Math.max(14, bars.length - 40));
  const [a, b] = peaks.slice(-2);
  const [i, j] = bars
    .map((c, k) =>
      k > 0 &&
      k < bars.length - 1 &&
      c.low < bars[k - 1].low &&
      c.low < bars[k + 1].low
        ? k
        : -1,
    )
    .filter((k) => k >= Math.max(14, bars.length - 40))
    .slice(-2);
  return {
    bullish:
      j != null && bars[j].low < bars[i].low && rsi[j - 14] > rsi[i - 14],
    close: last.close,
    rsi: rsi.at(-1)!,
    hist: macd.histogram!,
    macd: macd.MACD!,
    signal: macd.signal!,
    ema20: ema(20),
    ema50: ema(50),
    ema200: ema(200),
    atr: ta.ATR.calculate({ high, low, close: values, period: 14 }).at(-1)!,
    upper: bb.upper,
    lower: bb.lower,
    vwap:
      seconds <= 3600 && vol
        ? session.reduce(
            (n, b) => n + (b.volume * (b.high + b.low + b.close)) / 3,
            0,
          ) / vol
        : null,
    fib50: (top + bottom) / 2,
    fib618: top - 0.618 * (top - bottom),
    divergence:
      b != null && bars[b].high > bars[a].high && rsi[b - 14] < rsi[a - 14],
    relative:
      last.volume / (avg(bars.slice(-21, -1).map((b) => b.volume)) || Infinity),
    body: Math.abs(last.close - last.open) / (last.high - last.low || 1),
  };
}
export type Metrics = ReturnType<typeof indicators>;
export type Stage =
  "Watching" | "Breakout" | "Retest" | "Confirmed" | "Invalidated" | "Expired";
export type State = {
  stage: Stage;
  started?: number;
  locked?: Options;
  invalidation?: { time: number; price: number; stop?: number; level?: number };
  floor?: number;
  peak?: number;
  base?: number;
};
export type Event = {
  options?: Options;
  stage: Stage;
  time: number;
  price: number;
};
export function rules(level: number) {
  if (!Number.isFinite(level) || level <= 0) throw Error("Check LEVEL");
  return {
    level,
    trigger: (level * 301) / 300,
    low: (level * 299) / 300,
    stop: (level * 149) / 150,
  };
}
export function evaluate(
  s: State,
  bars: Bar[],
  frame: "1h" | "15m",
  m: Metrics,
  r: ReturnType<typeof rules>,
  opts: Options = defaults(r.level),
): State {
  const c = bars.at(-1)!,
    prev = bars.at(-2)!,
    time = c.time + periods[frame];
  const active = s.stage === "Breakout" || s.stage === "Retest";
  if (frame === "1h" && c.close < r.stop && (active || s.stage === "Confirmed"))
    return { stage: "Invalidated" };
  if (active && time - s.started! >= opts.hours * 3600)
    return { stage: "Expired" };
  if (!active) {
    if (
      frame === "1h" &&
      prev.close <= r.trigger &&
      c.close > r.trigger &&
      c.close > c.open &&
      m.relative >= opts.volume &&
      m.body >= opts.body / 100
    )
      return { stage: "Breakout", started: time };
    return s;
  }
  if (frame !== "15m" || time <= s.started!) return s;
  if (s.stage === "Breakout") {
    if (
      c.low <= r.trigger &&
      c.high >= r.low &&
      c.close >= r.low &&
      c.volume < prev.volume
    )
      return { ...s, stage: "Retest", floor: c.low, peak: c.high };
    return s;
  }
  if (c.close < r.low) return { stage: "Breakout", started: s.started };
  if (c.low <= s.floor!)
    return { ...s, floor: c.low, peak: c.high, base: undefined };
  // Freeze the intervening high once a higher swing low has been confirmed.
  const pivot =
    prev.low < bars.at(-3)!.low && prev.low < c.low && prev.low > s.floor!;
  const base = pivot ? prev.low : s.base;
  if (base && c.low < base)
    return { ...s, base: undefined, peak: Math.max(c.high, s.peak!) };
  if (
    base &&
    c.close > Math.max(s.peak!, r.trigger) &&
    c.close > c.open &&
    c.volume > prev.volume &&
    m.rsi >= 50 &&
    m.rsi <= 70 &&
    m.hist > 0 &&
    c.close > m.ema20 &&
    !m.divergence
  )
    return { stage: "Confirmed" };
  return { ...s, base, peak: base ? s.peak : Math.max(s.peak!, c.high) };
}
export function replay(
  h: History,
  now: number,
  level: number,
  initial: State = { stage: "Watching" },
  since = now - 48 * 3600,
  side: Side = "Long",
  opts: Options = defaults(level),
  metric = (frame: Frame, rows: Bar[]) => indicators(rows, periods[frame]),
) {
  const events: Event[] = [];
  const closed = (f: Frame) => h[f].filter((b) => b.time + periods[f] <= now);
  const jobs = (["1h", "15m"] as const)
    .flatMap((f) => {
      const arr = closed(f);
      return arr
        .map((c, i) => ({ f, c, i, arr, time: c.time + periods[f] }))
        .filter((x) => x.time > since && x.i >= 60);
    })
    .sort((a, b) => a.time - b.time);
  let state = initial;
  for (const { f, c, i, arr, time } of jobs) {
    const bars = arr.slice(Math.max(0, i - 359), i + 1);
    if (f === "15m" && state.stage !== "Breakout" && state.stage !== "Retest")
      continue;
    // Mirror price and momentum for shorts so pivot and timing rules stay identical.
    const m = metric(f, bars.slice(-360));
    const recent = bars.slice(-3);
    const active = state.stage === "Breakout" || state.stage === "Retest";

    // A confirmed setup keeps its own invalidation even as new breakout levels move.
    const locked = state.locked;
    const confirmedStop =
      state.stage === "Confirmed" && locked
        ? levels(locked, side).stop
        : undefined;
    const invalidating =
      confirmedStop !== undefined && sign(side) * (c.close - confirmedStop) < 0;
    const config =
      locked && (active || invalidating)
        ? locked
        : strategy(opts, bars.slice(0, -1));
    const limits = levels(config, side);
    if (confirmedStop !== undefined) limits.stop = confirmedStop;
    const r =
      side === "Long"
        ? limits
        : {
            level: -limits.level,
            trigger: -limits.trigger,
            low: -limits.high,
            stop: -limits.stop,
          };
    const next =
      side === "Long"
        ? evaluate(state, recent, f, m, r, config)
        : evaluate(
            state,
            recent.map((b) => ({
              ...b,
              open: -b.open,
              close: -b.close,
              high: -b.low,
              low: -b.high,
            })),
            f,
            {
              ...m,
              rsi: 100 - m.rsi,
              hist: -m.hist,
              ema20: -m.ema20,
              divergence: m.bullish,
            },
            r,
            config,
          );
    if (next.stage === "Breakout" && !active) {
      if ((config.liquidity ?? 0) > turnover(bars)) continue;
      if (config.alignment && sign(side) * (m.ema20 - m.ema50) <= 0) continue;
      if (config.mode && config.mode !== "Manual") next.locked = config;
    } else if (
      active &&
      state.locked &&
      (next.stage === "Breakout" ||
        next.stage === "Retest" ||
        next.stage === "Confirmed")
    )
      next.locked = state.locked;
    // Record the original (unmirrored) candle once, even when later prices recover.
    if (next.stage === "Invalidated" && state.stage !== "Invalidated") {
      next.invalidation = {
        time,
        price: c.close,
        stop: limits.stop,
        level: limits.level,
      };
    }
    if (next.stage !== state.stage)
      events.push({
        stage: next.stage,
        time,
        price: c.close,
        ...(config.mode && config.mode !== "Manual" ? { options: config } : {}),
      });
    state = next;
  }
  return { state, events };
}
export function backtest(
  h: History,
  end: number,
  days: number,
  hold: number,
  cost: number,
  opts: Options,
  side: Side,
  sim: Simulation = { stop: 0, target: 0, split: false },
): Result {
  const start = Math.max(
    end - days * 86400,
    h["15m"][0]?.time + 60 * 900,
    h["1h"][0]?.time + 60 * 3600,
  );
  const bars = h["15m"].filter((b) => b.time + 900 <= end);
  if (
    !Number.isFinite(start) ||
    start >= end ||
    !bars.length ||
    bars[0].time > start - 60 * 900 ||
    !h["1h"].length ||
    h["1h"][0].time > start - 60 * 3600
  )
    throw Error("Insufficient continuous history");
  const splitAt = sim.split
    ? start + Math.floor(((end - start) * 0.7) / 900) * 900
    : undefined;
  const { events } = replay(h, end, opts.level, undefined, start, side, opts);
  const curve = [100];
  const signals = events.filter((e) => e.stage === "Confirmed");
  const trades: Result["trades"] = [];
  let equity = 1,
    peak = 1,
    drawdown = 0,
    free = start;
  for (const e of signals) {
    if (e.time < free) continue;
    const i = bars.findIndex((b) => b.time === e.time);
    if (i < 0) continue;
    const entry = bars[i].open;
    const outcome = simulateExit(
      bars.slice(i, i + hold * 4),
      hold * 4,
      entry,
      side,
      sim,
    );
    if (!outcome) continue;
    const { exit, time, reason } = outcome;
    if (splitAt && e.time < splitAt && time > splitAt) continue;
    const net =
      sign(side) * (exit / entry - 1) * 100 - cost * (1 + exit / entry);
    trades.push({
      time: e.time,
      entry,
      exit,
      net,
      reason,
      level: levels(e.options ?? opts, side).level,
    });
    free = time;
    equity *= Math.max(0, 1 + net / 100);
    curve.push(equity * 100);
    peak = Math.max(peak, equity);
    drawdown = Math.max(drawdown, 100 * (1 - equity / peak));
  }
  const gains = trades.filter((x) => x.net > 0),
    losses = trades.filter((x) => x.net < 0);
  const sum = (rows: typeof trades) => rows.reduce((n, x) => n + x.net, 0);
  const factor = losses.length ? sum(gains) / -sum(losses) : null;
  return {
    curve,
    splitAt,
    sample:
      splitAt && trades.some((t) => t.time >= splitAt)
        ? 100 *
          (trades
            .filter((t) => t.time >= splitAt)
            .reduce((v, t) => v * Math.max(0, 1 + t.net / 100), 1) -
            1)
        : undefined,
    average: sum(trades) / (trades.length || 1),
    factor,
    reward:
      factor !== null && gains.length
        ? (factor * losses.length) / gains.length
        : null,
    side,
    start,
    end,
    count: signals.length,
    trades,
    winRate: trades.length
      ? (100 * trades.filter((x) => x.net > 0).length) / trades.length
      : null,
    total: 100 * (equity - 1),
    drawdown,
  };
}

export function simulateExit(
  bars: Bar[],
  count: number,
  entry: number,
  side: Side,
  sim: Simulation,
) {
  const d = sign(side),
    stop = entry * (1 - (d * sim.stop) / 100),
    target = entry * (1 + (d * sim.target) / 100);
  for (const [i, b] of bars.entries()) {
    const time = b.time + 900;
    // A gap fills at the open. When intrabar order is unknown, assume stop first.
    if (sim.stop && d * (b.open - stop) <= 0)
      return { exit: b.open, time, reason: "stop" } as const;
    if (sim.target && d * (b.open - target) >= 0)
      return { exit: b.open, time, reason: "target" } as const;
    if (sim.stop && d * ((d === 1 ? b.low : b.high) - stop) <= 0)
      return { exit: stop, time, reason: "stop" } as const;
    if (sim.target && d * ((d === 1 ? b.high : b.low) - target) >= 0)
      return { exit: target, time, reason: "target" } as const;
    if (i === count - 1)
      return { exit: b.close, time, reason: "time" } as const;
  }
}
