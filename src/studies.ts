import ta from "technicalindicators";
import { indicators, type Bar } from "./engine.ts";
import {
  aggregate,
  clocks,
  mean,
  min,
  max,
  pivots,
  deviation,
  type Horizon,
} from "./lens.ts";
export type Zone = {
  value: number;
  low: number;
  high: number;
  hits: number;
  strength: number;
  why: string[];
};
function calendar(daily: Bar[], until: number) {
  const days = daily.filter((x) => x.time + 86400 <= until);
  if (!days.length) return [];
  const current = new Date((until + 12600) * 1000);
  const rows = [days.at(-1)!];
  for (const offset of [
    (current.getUTCDay() + 6) % 7,
    current.getUTCDate() - 1,
  ]) {
    const end = days.length - offset;
    if (end <= 0) continue;
    const size =
      rows.length === 1
        ? 7
        : new Date(
            Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 0),
          ).getUTCDate();
    if (end >= size) rows.push(aggregate(days.slice(end - size, end)));
  }
  return rows;
}
export function study(b: Bar[], f: Horizon, daily: Bar[]) {
  if (b.length < 35) return;
  const step = clocks[f],
    c = b.at(-1)!,
    prev = b.at(-2)!,
    price = c.close,
    time = c.time + step;
  if (b.some((x, i) => i > 0 && x.time !== b[i - 1].time + step)) return;
  const m = indicators(b, step),
    values = b.map((x) => x.close),
    high = b.map((x) => x.high),
    low = b.map((x) => x.low),
    volume = b.map((x) => x.volume);
  const input = { high, low, close: values, volume, period: 14 };
  const adx = ta.ADX.calculate(input).at(-1),
    atrs = ta.ATR.calculate(input),
    atr = Math.max(m.atr, price * 0.00001);
  const percentile =
    (100 * atrs.slice(-100).filter((x) => x < atr && x < m.atr).length) /
    Math.min(atrs.length, 100);
  const ema = (period: number) => ta.EMA.calculate({ values, period }).at(-1);
  const wma = (period: number) => ta.WMA.calculate({ values, period });
  const fast = wma(10).slice(10),
    hma = ta.WMA.calculate({
      values: wma(20).map((x, i) => 2 * fast[i] - x),
      period: 4,
    }).at(-1);
  const mid = (n: number, offset = 0) => {
    if (b.length < n + offset) return;
    const r = b.slice(-n - offset, offset ? -offset : undefined);
    return (max(r) + min(r)) / 2;
  };
  const rows = b.slice(-20),
    prior = b.slice(-21, -1),
    top = max(prior),
    bottom = min(prior),
    width = m.upper - m.lower;
  const weighted = (rows: Bar[], typical = true) => {
    const vol = mean(rows.map((x) => x.volume));
    return vol
      ? mean(
          rows.map(
            (x) =>
              x.volume * (typical ? (x.high + x.low + x.close) / 3 : x.close),
          ),
        ) / vol
      : null;
  };
  const { hi, lo } = pivots(b),
    peak = hi.map((i) => high[i]),
    floor = lo.map((i) => low[i]);
  const rsi = ta.RSI.calculate({ values, period: 14 });
  const flags: string[] = [];
  function swings(idx: number[], prices: number[], up: boolean) {
    if (idx.length < 2) return;
    const [i, j] = idx.slice(-2),
      delta = prices[j] - prices[i],
      k = up ? 1 : -1;
    flags.push(up ? (delta > 0 ? "HH" : "LH") : delta > 0 ? "HL" : "LL");
    if (j < b.length - 10) return;
    if (Math.abs(delta) < 0.5 * atr)
      flags.push(up ? "doubleTop" : "doubleBottom");
    if (
      idx.length >= 3 &&
      Math.abs(prices[idx.at(-3)!] - prices[j]) < atr &&
      -delta * k > atr
    )
      flags.push(up ? "shoulders" : "inverse");
    if (i >= 14 && delta * (rsi[j - 14] - rsi[i - 14]) < 0)
      flags.push(
        up
          ? delta > 0
            ? "bearDiv"
            : "hiddenBear"
          : delta < 0
            ? "bullDiv"
            : "hiddenBull",
      );
  }
  swings(hi, high, true);
  swings(lo, low, false);
  const p = peak.at(-1) ?? top,
    l = floor.at(-1) ?? bottom;
  const structure =
    flags.includes("HH") && flags.includes("HL")
      ? 1
      : flags.includes("LH") && flags.includes("LL")
        ? -1
        : 0;
  const br =
    price > p && prev.close <= p ? 1 : price < l && prev.close >= l ? -1 : 0;
  if (br) flags.push(br * structure < 0 ? "choch" : "bos");
  const sweep = c.high > p && price < p ? -1 : c.low < l && price > l ? 1 : 0;
  if (sweep) flags.push("sweep");
  if ((prev.close > p && price < p) || (prev.close < l && price > l))
    flags.push("failed");
  if (
    (prev.close > p && c.low <= p && price > p) ||
    (prev.close < l && c.high >= l && price < l)
  )
    flags.push("flip");
  if (
    (price - c.open) * (prev.close - prev.open) < 0 &&
    Math.min(c.open, price) <= Math.min(prev.open, prev.close) &&
    Math.max(c.open, price) >= Math.max(prev.open, prev.close)
  )
    flags.push("engulf");
  if (
    Math.min(c.open, price) - c.low > 2 * Math.abs(price - c.open) &&
    m.body > 0.06 &&
    c.high - Math.max(price, c.open) < 0.2 * (c.high - c.low)
  )
    flags.push("hammer");
  if (c.low > b.at(-3)!.high || c.high < b.at(-3)!.low) flags.push("gap");
  if (
    Math.abs(price - c.open) > 1.5 * atr &&
    (price - c.open) * (prev.close - prev.open) < 0
  )
    flags.push("block");
  if (peak.length >= 2 && floor.length >= 2) {
    const a = p - peak.at(-2)!,
      d = l - floor.at(-2)!;
    if (a < 0 && d > 0) flags.push("triangle");
    if (a * d > 0 && Math.abs(a - d) < atr) flags.push("channel");
    if (
      a * d > 0 &&
      a * (values.at(-6)! - values.at(-13)!) < 0 &&
      Math.abs(values.at(-6)! - values.at(-13)!) > 3 * atr
    )
      flags.push("flag");
  }
  if (m.relative >= 2) flags.push("spike");
  const anchors = [...hi, ...lo].sort((a, b) => a - b);
  const avwap = weighted(b.slice(anchors.at(-1) ?? -20));
  const window = b.slice(-100),
    base = min(window),
    span = max(window) - base;
  const bins = Array<number>(24).fill(0);
  for (const x of window)
    bins[
      Math.min(
        23,
        Math.floor(
          (((x.close + x.low + x.high) / 3 - base) / (span || 1)) * 24,
        ),
      )
    ] += x.volume;
  const profile =
    span && Math.max(...bins) > 0
      ? base + (span * (bins.indexOf(Math.max(...bins)) + 0.5)) / 24
      : null;
  let oldUpper = 0,
    st = 0,
    upper = 0,
    lower = 0;
  atrs.forEach((v, i) => {
    const j = b.length - atrs.length + i,
      mid = (high[j] + low[j]) / 2;
    const u = mid + 3 * v,
      d = mid - 3 * v;
    upper = !i || u < upper || values[j - 1] > upper ? u : upper;
    lower = !i || d > lower || values[j - 1] < lower ? d : lower;
    st =
      !i || st === oldUpper
        ? values[j] <= upper
          ? upper
          : lower
        : values[j] >= lower
          ? lower
          : upper;
    oldUpper = upper;
  });
  const histogram = ta.MACD.calculate({
    values,
    fastPeriod: 12,
    slowPeriod: 26,
    signalPeriod: 9,
    SimpleMAOscillator: false,
    SimpleMASignal: false,
  });
  const trend =
    Math.sign(price - m.ema20) ===
    Math.sign(m.ema20 - (m.ema50 ?? mean(values)))
      ? Math.sign(price - m.ema20)
      : 0;
  const power = adx?.adx ?? 0,
    compression =
      m.upper < m.ema20 + 1.5 * atr && m.lower > m.ema20 - 1.5 * atr;
  const expanding = c.high - c.low > 1.6 * atr,
    shock = percentile >= 95 || c.high - c.low > 3 * atr;
  const thin = mean(volume.slice(-20)) === 0 || m.relative < 0.15;
  const regime =
    power < 18
      ? "flat"
      : !trend || structure * trend < 0
        ? "changing"
        : trend > 0
          ? power >= 25
            ? "strongUp"
            : "weakUp"
          : power >= 25
            ? "strongDown"
            : "weakDown";
  const tenkan = mid(9)!,
    kijun = mid(26)!;
  const stats: Record<string, number | null | undefined> = {
    ...{
      EMA9: ema(9),
      EMA20: m.ema20,
      EMA50: m.ema50,
      EMA100: ema(100),
      EMA200: m.ema200,
    },
    SMA50: mid(50) && mean(values.slice(-50)),
    SMA200: mid(200) && mean(values.slice(-200)),
    VWMA20: weighted(rows, false),
    HMA20: hma,
    Supertrend: st,
    Tenkan: tenkan,
    Kijun: kijun,
    "Senkou A +26": (tenkan + kijun) / 2,
    "Senkou B +26": mid(52),
    "Chikou -26": price,
    RSI: m.rsi,
    StochRSI: ta.StochasticRSI.calculate({
      values,
      rsiPeriod: 14,
      stochasticPeriod: 14,
      kPeriod: 3,
      dPeriod: 3,
    }).at(-1)?.k,
    MACD: m.macd,
    Signal: m.signal,
    Histogram: m.hist,
    ADX: power,
    "+DI": adx?.pdi,
    "−DI": adx?.mdi,
    CCI: ta.CCI.calculate({ ...input, period: 20 }).at(-1),
    "Williams %R": ta.WilliamsR.calculate(input).at(-1),
    ROC: ta.ROC.calculate({ values, period: 12 }).at(-1),
    MFI: ta.MFI.calculate(input).at(-1),
    ATR: m.atr,
    "ATR %ile": percentile,
    "BB+": m.upper,
    "BB−": m.lower,
    "BBW %": (100 * width) / mean(values.slice(-20)),
    "KC+": m.ema20 + 1.5 * atr,
    "KC−": m.ema20 - 1.5 * atr,
    "DC+": top,
    "DC−": bottom,
    "HV20 %":
      100 * deviation(rows.map((x, i) => Math.log(x.close / prior[i].close))),
    RVOL: m.relative,
    OBV: ta.OBV.calculate({ close: values, volume }).at(-1),
    CMF: mean(volume.slice(-20))
      ? mean(
          rows.map(
            (x) =>
              (x.volume * (2 * x.close - x.high - x.low)) /
              (x.high - x.low || 1),
          ),
        ) / mean(volume.slice(-20))
      : null,
    VWAP: m.vwap ?? weighted(rows),
    AVWAP: avwap,
    POC: profile,
    ΔEMA20:
      m.ema20 -
      ta.EMA.calculate({ period: 20, values: values.slice(0, -1) }).at(-1)!,
    ΔMACD: m.hist - (histogram.at(-2)?.histogram ?? m.hist),
  };
  if (b.length >= 51) {
    const old = ta.EMA.calculate({
      period: 50,
      values: values.slice(0, -1),
    }).at(-1)!;
    stats["ΔEMA50"] = m.ema50 - old;
    if ((m.ema20 - m.ema50) * (m.ema20 - stats["ΔEMA20"]! - old) < 0)
      flags.push("cross");
  }
  for (const key of Object.keys(stats))
    if (!Number.isFinite(stats[key])) stats[key] = null;
  const points: { value: number; source: string }[] = [];
  function add(source: string, ...v: (number | null | undefined)[]) {
    for (const value of v)
      if (value && value > 0 && Number.isFinite(value))
        points.push({ value, source });
  }
  add("supply", ...peak.slice(-16));
  add("demand", ...floor.slice(-16));
  add("channelEdge", top, bottom);
  for (const [i, x] of calendar(daily, time).entries()) {
    const pivot = (x.high + x.low + x.close) / 3;
    add(
      ["daily", "weekly", "monthly"][i],
      x.high,
      x.low,
      pivot,
      2 * pivot - x.low,
      2 * pivot - x.high,
    );
  }
  for (const v of [0.382, 0.5, 0.618, 1.272, 1.618]) {
    const n = bottom + v * (top - bottom);
    stats["Fib " + v] = n;
    add("fib", n, top - v * (top - bottom));
  }
  add("moving", m.ema20, m.ema50, m.ema200);
  add("anchor", avwap);
  add("profile", profile);
  const unit = 10 ** (Math.floor(Math.log10(price)) - 1);
  add("round", Math.round(price / unit) * unit);
  for (const i of [...hi, ...lo].slice(-30)) {
    const level = hi.includes(i) ? high[i] : low[i];
    if ((values[i] - level) * (price - level) < 0) add("flip", level);
  }
  const tol = Math.max(0.22 * atr, price * 0.0005);
  const groups: { value: number; source: string }[][] = [];
  for (const point of points.sort((a, b) => a.value - b.value)) {
    const last = groups.at(-1);
    if (last && point.value - last[0].value <= 2 * tol) last.push(point);
    else groups.push([point]);
  }
  const zones: Zone[] = groups
    .map((g) => {
      const value = mean(g.map((x) => x.value)),
        why = [...new Set(g.map((x) => x.source))];
      const touches = window.filter(
        (x, i) =>
          x.low <= value + tol &&
          x.high >= value - tol &&
          (!i ||
            window[i - 1].low > value + tol ||
            window[i - 1].high < value - tol),
      );
      const hits = touches.length;
      const quality = mean(
        touches.map(
          (x) =>
            Math.min(1, Math.abs(x.close - value) / atr) *
            Math.min(2, x.volume / (mean(volume.slice(-20)) || 1)),
        ),
      );
      return {
        value,
        low: Math.max(value * 0.01, value - tol),
        high: value + tol,
        hits,
        why,
        strength: Math.min(
          100,
          Math.round(why.length * 18 + Math.min(5, hits) * 8 + quality * 12),
        ),
      };
    })
    .filter(
      (z) =>
        z.why.length > 1 ||
        z.hits >= 2 ||
        z.why.includes("supply") ||
        z.why.includes("demand"),
    );
  const above = zones.filter((z) => z.low > price).slice(0, 3),
    below = zones
      .filter((z) => z.high < price)
      .reverse()
      .slice(0, 3);
  return {
    f,
    time,
    price,
    atr,
    trend,
    power,
    structure,
    regime,
    flags,
    compression,
    expanding,
    shock,
    thin,
    stats,
    above,
    below,
    br,
    sweep,
    prev,
    bar: c,
    top,
    bottom,
    prevHigh: max(b.slice(-22, -2)),
    prevLow: min(b.slice(-22, -2)),
    wasTight: deviation(prior.map((x) => x.close)) * 4 < 3 * atr,
    turnover: mean(prior.map((x) => x.close * x.volume)),
  };
}
export type Study = NonNullable<ReturnType<typeof study>>;
export type Studies = Partial<Record<Horizon, Study>>;
