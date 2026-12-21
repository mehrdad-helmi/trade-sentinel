import type { Bar, Frame, History } from "./engine.ts";
import type { Side, Position } from "./model.ts";
export const version = "0.6.0";
export const clocks = {
  "5m": 300,
  "15m": 900,
  "1h": 3600,
  "4h": 14400,
  "1d": 86400,
  "1w": 604800,
};
export type Horizon = keyof typeof clocks;
export const horizons = Object.keys(clocks) as Horizon[];
export const methods = [
  "trend",
  "retest",
  "pullback",
  "mean",
  "range",
  "momentum",
  "squeeze",
  "trap",
  "divergence",
  "rejection",
] as const;
export type Method = (typeof methods)[number];
export const styles = ["auto", "scalp", "day", "swing", "position"] as const;
export const risks = ["careful", "balanced", "bold"] as const;
export const events = [
  "near",
  "break",
  "trend",
  "entry",
  "exit",
  "risk",
  "trap",
  "divergence",
  "shock",
  "invalid",
  "watch",
] as const;
export type EventName = (typeof events)[number];
export const basic = {
  style: "auto" as (typeof styles)[number],
  risk: "balanced" as (typeof risks)[number],
  quality: 65,
  rr: 1.5,
  counter: false,
  fee: 0,
  carry: 0,
  budget: 0,
  since: 0,
  methods: [...methods],
  frames: [...horizons],
  alerts: [] as EventName[],
};
export type Plan = typeof basic;
export function plan(raw?: Plan): Plan {
  if (raw === undefined) return basic;
  const list = <T>(a: T[], options: readonly T[]) =>
    Array.isArray(a) &&
    a.length <= options.length &&
    a.every((x) => options.includes(x)) &&
    new Set(a).size === a.length;
  const ok = (v: number, max: number) =>
    Number.isFinite(v) && v >= 0 && v <= max;
  if (
    !raw ||
    !styles.includes(raw.style) ||
    !risks.includes(raw.risk) ||
    typeof raw.counter !== "boolean" ||
    !ok(raw.quality, 100) ||
    !ok(raw.rr, 50) ||
    !ok(raw.fee, 5) ||
    !ok(raw.carry, 1e12) ||
    !ok(raw.since, 1e11) ||
    !ok(raw.budget, 1e12) ||
    !list(raw.methods, methods) ||
    !list(raw.frames, horizons) ||
    !raw.frames.length ||
    !list(raw.alerts, events)
  )
    throw Error("invalidSettings");
  const {
    style,
    risk,
    quality,
    rr,
    counter,
    fee,
    carry,
    budget,
    since,
    methods: m,
    frames,
    alerts,
  } = raw;
  return {
    style,
    risk,
    quality,
    rr,
    counter,
    fee,
    carry,
    budget,
    since,
    methods: m,
    frames,
    alerts,
  };
}
export const mean = (x: number[]) =>
  x.reduce((s, n) => s + n, 0) / (x.length || 1);
export const deviation = (x: number[]) => {
  const m = mean(x);
  return Math.sqrt(mean(x.map((v) => (v - m) ** 2)));
};
export const max = (b: Bar[]) => Math.max(...b.map((x) => x.high));
export const min = (b: Bar[]) => Math.min(...b.map((x) => x.low));
export function aggregate(b: Bar[]): Bar {
  return {
    time: b[0].time,
    open: b[0].open,
    close: b.at(-1)!.close,
    high: max(b),
    low: min(b),
    volume: b.reduce((n, x) => n + x.volume, 0),
  };
}
// Monday-labelled sessions, preserving the exchange daily open offset.
export function weeks(daily: Bar[]) {
  const result: Bar[] = [];
  for (let i = 0; i + 6 < daily.length; i++) {
    const start = daily[i].time;
    if (new Date((start + 12600) * 1000).getUTCDay() !== 1) continue;
    const week = daily.slice(i, i + 7);
    if (week.every((b, j) => b.time === start + j * 86400))
      result.push(aggregate(week));
  }
  return result;
}
export const series = (h: History, f: Horizon) =>
  f === "1w" ? weeks(h["1d"] ?? []) : h[f];
export function pivots(b: Bar[]) {
  const hi: number[] = [],
    lo: number[] = [];
  for (let i = 2; i < b.length - 2; i++) {
    const n = [b[i - 2], b[i - 1], b[i + 1], b[i + 2]];
    if (b[i].high > max(n)) hi.push(i);
    if (b[i].low < min(n)) lo.push(i);
  }
  return { hi, lo };
}
export function localLevels(b: Bar[], gap: number) {
  const price = b.at(-1)!.close,
    { hi, lo } = pivots(b);
  const high = hi.map((i) => b[i].high).filter((v) => v > price + gap);
  const low = lo.map((i) => b[i].low).filter((v) => v < price - gap);
  return {
    level: Math.min(
      ...high,
      max(b.slice(-24)) > price + gap ? max(b.slice(-24)) : Infinity,
    ),
    support: Math.max(
      ...low,
      min(b.slice(-24)) < price - gap ? min(b.slice(-24)) : 0,
    ),
  };
}
export function outcome(p: Position, price: number, c: Plan, portion = 1) {
  const k = p.side === "Long" ? 1 : -1,
    fee = c.fee / 100;
  const gross = (price - p.entry) * k * p.size;
  const net = gross - (p.entry + price) * p.size * fee - c.carry;
  return {
    gross: gross * portion,
    net: net * portion,
    roi: (100 * net) / p.margin,
    remaining: p.size * (1 - portion),
    even: (p.entry * (k + fee) + c.carry / p.size) / (k - fee),
  };
}
export function relative(a: Bar[], b: Bar[]) {
  const map = new Map(b.map((x) => [x.time, x.close]));
  const pairs = a.slice(-61).map((x) => [x.close, map.get(x.time)!]);
  if (pairs.length < 21 || pairs.some((x) => !x[1])) return;
  const returns = (i: number) =>
    pairs.slice(1).map((x, j) => Math.log(x[i] / pairs[j][i]));
  const x = returns(0),
    y = returns(1),
    sx = deviation(x),
    sy = deviation(y),
    mx = mean(x),
    my = mean(y);
  return {
    correlation:
      sx && sy
        ? mean(x.map((v, i) => (v - mx) * (y[i] - my))) / (sx * sy)
        : null,
    strength: 100 * (Math.exp((mx - my) * x.length) - 1),
    count: x.length,
  };
}
export type Context = {
  symbol: string;
  frames: Partial<Record<Horizon, ReturnType<typeof relative>>>;
};
export type Depth = { spread: number; imbalance: number; time: number };
