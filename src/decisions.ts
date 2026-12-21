import {
  basic,
  clocks,
  horizons,
  methods,
  type Method,
  type Plan,
  type Horizon,
} from "./lens.ts";
import type { Study, Studies } from "./studies.ts";
import type { Side } from "./model.ts";

const weights = {
  scalp: [30, 30, 25, 10, 5, 0],
  day: [10, 20, 30, 25, 10, 5],
  swing: [0, 5, 15, 30, 30, 20],
  position: [0, 0, 5, 15, 35, 45],
};
export function decision(
  x: Study,
  all: Studies,
  side: Side,
  plan: Plan = basic,
) {
  const k = side === "Long" ? 1 : -1,
    { price, bar, prev, atr, stats: s, flags } = x;
  const style =
    plan.style === "auto"
      ? clocks[x.f] <= 900
        ? "scalp"
        : x.f === "1h"
          ? "day"
          : x.f === "1w"
            ? "position"
            : "swing"
      : plan.style;
  let sum = 0,
    vote = 0,
    expected = 0;
  horizons.forEach((f, i) => {
    const w = weights[style][i];
    if (!plan.frames.includes(f)) return;
    expected += w;
    if (!all[f]) return;
    sum += w;
    vote += w * all[f]!.trend * k;
  });
  const alignment = vote / (sum || 1),
    coverage = sum / (expected || 1);
  const near = (k > 0 ? x.below : x.above)[0],
    next = k > 0 ? x.above : x.below;
  const edge = k > 0 ? x.top : x.bottom,
    lastEdge = k > 0 ? x.prevHigh : x.prevLow;
  const pressure = k * (price - bar.open) > 0,
    rising = k * (price - prev.close) > 0;
  const touch = near && Math.abs(near.value - price) < atr * 1.25;
  const impulse = k * s.Histogram! > 0 && k * (s.RSI! - 50) > 0;
  const trend = k * x.trend > 0 && x.power >= 18;
  const divergence = flags.some((v) =>
    (k > 0 ? ["bullDiv", "hiddenBull"] : ["bearDiv", "hiddenBear"]).includes(v),
  );
  const check: Record<Method, boolean> = {
    trend: trend && rising && impulse,
    retest:
      k * (prev.close - lastEdge) > 0 &&
      k * (price - lastEdge) > 0 &&
      (k > 0 ? bar.low <= lastEdge : bar.high >= lastEdge) &&
      bar.volume < prev.volume,
    pullback:
      trend &&
      pressure &&
      k * (price - s.EMA20!) > 0 &&
      (k > 0 ? bar.low <= s.EMA20! : bar.high >= s.EMA20!),
    mean:
      x.power < 22 &&
      rising &&
      (k > 0
        ? prev.close < s["BB−"]! && price > s["BB−"]!
        : prev.close > s["BB+"]! && price < s["BB+"]!),
    range: x.regime === "flat" && !!touch && pressure,
    momentum: impulse && pressure && k * (price - edge) > 0 && s.RVOL! >= 1.5,
    squeeze: x.wasTight && x.expanding && k * (price - edge) > 0 && s.RVOL! > 1,
    trap: x.sweep === k && pressure && flags.includes("failed"),
    divergence: divergence && pressure && rising,
    rejection:
      !!touch &&
      pressure &&
      (k > 0 ? bar.low <= near.high : bar.high >= near.low),
  };
  const matched = methods.filter((v) => check[v] && plan.methods.includes(v));
  const trigger =
    k > 0
      ? Math.max(next[0]?.high ?? x.top, price) + 0.1 * atr
      : Math.max(
          price * 0.01,
          Math.min(next[0]?.low ?? x.bottom, price) - 0.1 * atr,
        );
  const stop = Math.max(
    price * 0.01,
    near
      ? (k > 0 ? near.low : near.high) - k * 0.25 * atr
      : price - k * 1.5 * atr,
  );
  const target = next[0]?.value ?? Math.max(price * 0.01, price + k * 2 * atr);
  const cost = plan.fee * 0.01;
  const rr = Math.max(
    0,
    (k * (target - price) - cost * (price + target)) /
      (Math.abs(price - stop) + cost * (price + stop)),
  );
  const parts = {
    structure: 10 + 10 * x.structure * k,
    agreement: Math.round(10 * (1 + alignment) * coverage),
    power: trend ? 15 : x.regime === "flat" ? 8 : 0,
    volume: x.thin ? 0 : Math.min(15, Math.round(s.RVOL! * 10)),
    momentum: impulse ? 10 : pressure ? 5 : 0,
    zone: Math.round((near?.strength ?? 0) / 10),
    reward: Math.min(10, Math.round(rr * 5)),
  };
  const score = Object.values(parts).reduce((a, b) => a + b, 0);
  const quality =
    plan.quality + { careful: 10, balanced: 0, bold: -5 }[plan.risk];
  const blockers: string[] = [];
  if (!matched.length) blockers.push("noPattern");
  if (!plan.counter && alignment < -0.15) blockers.push("against");
  if (
    coverage < 0.5 ||
    !plan.frames.includes(x.f) ||
    !Number.isFinite(x.power) ||
    !s.ATR
  )
    blockers.push("missing");
  if (x.thin) blockers.push("thin");
  if (x.shock && plan.risk !== "bold") blockers.push("shock");
  if (rr < plan.rr) blockers.push("lowReward");
  if (score < quality) blockers.push("lowScore");
  const ready = !blockers.length;
  const entry = ready ? price : trigger;
  const objective = ready
    ? target
    : (next.find((z) => k * (z.value - entry) > 0)?.value ??
      Math.max(price * 0.005, entry + k * 2 * atr));
  const invalid = ready
    ? stop
    : Math.max(price * 0.001, entry - k * 0.75 * atr);
  return {
    side,
    score,
    parts,
    coverage,
    alignment,
    matched,
    blockers,
    ready,
    entry,
    objective,
    invalid,
    stop,
    rr,
    expires:
      x.time +
      clocks[x.f] * { scalp: 4, day: 6, swing: 8, position: 12 }[style],
    style,
    projected: !next.some((z) => z.value === objective),
  };
}
export type Decision = ReturnType<typeof decision>;
