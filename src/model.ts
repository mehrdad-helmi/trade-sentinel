import type { Bar, Metrics, Frame, History, State } from "./engine.ts";
export const directions = ["Long", "Short"] as const;
export type Side = (typeof directions)[number];
export type Position = {
  side: Side;
  entry: number;
  size: number;
  margin: number;
  leverage: number;
  liquidation: number;
};
export type Options = {
  level: number;
  support: number;
  volume: number;
  body: number;
  hours: number;
};
export type Settings = Options & {
  prices: number[];
  warning: number;
  summary: number;
  startup: boolean;
  position: Position | null;
};
export const defaults = (level: number): Settings => ({
  level,
  support: +(level * 0.96).toPrecision(8),
  volume: 1.5,
  body: 60,
  hours: 12,
  prices: [],
  warning: 5,
  summary: 0,
  startup: true,
  position: null,
});
export function validate(s: Settings): Settings {
  const between = (x: number, min = 1e-10, max = Number.MAX_SAFE_INTEGER) =>
    Number.isFinite(x) && x >= min && x <= max;
  if (
    !s ||
    !between(s.level) ||
    !between(s.support) ||
    s.support >= s.level ||
    !between(s.volume, 0.1, 20) ||
    !between(s.body, 0, 100) ||
    !between(s.hours, 1, 48) ||
    !between(s.warning, 0.1, 100) ||
    ![0, 15, 30, 60, 240, 1440].includes(s.summary) ||
    typeof s.startup !== "boolean" ||
    !Array.isArray(s.prices) ||
    s.prices.length > 20 ||
    s.prices.some((v) => !between(v))
  )
    throw Error(
      "Use positive levels with support below resistance. Check the alert and strategy limits.",
    );
  const p = s.position;
  if (
    p !== null &&
    (!p ||
      !directions.includes(p.side) ||
      ![p.entry, p.size, p.margin, p.liquidation].every((v) => between(v)) ||
      !between(p.leverage, 1, 125) ||
      (p.side === "Long" ? p.liquidation >= p.entry : p.liquidation <= p.entry))
  )
    throw Error(
      "Enter all six position fields. Liquidation must be above a short entry or below a long entry.",
    );
  return {
    level: s.level,
    support: s.support,
    volume: s.volume,
    body: s.body,
    hours: s.hours,
    warning: s.warning,
    summary: s.summary,
    startup: s.startup,
    prices: [...new Set(s.prices)],
    position: p && {
      entry: p.entry,
      margin: p.margin,
      side: p.side,
      leverage: p.leverage,
      liquidation: p.liquidation,
      size: p.size,
    },
  };
}
export const sign = (side: Side) => (side === "Long" ? 1 : -1);
export const pnl = (p: Position, price: number) =>
  sign(p.side) * (price - p.entry) * p.size;
export const distance = (p: Position, price: number) =>
  (sign(p.side) * (price - p.liquidation) * 100) / price;
export const levels = (s: Options, side: Side) => {
  const level = side === "Long" ? s.level : s.support,
    d = sign(side);
  return {
    level,
    trigger: (level * (300 + d)) / 300,
    stop: (level * (150 - d)) / 150,
    low: (level * 299) / 300,
    high: (level * 301) / 300,
  };
};
export function zones(bars: Bar[], price: number, atr: number) {
  const rows = bars.slice(-160),
    gap = Math.max(0.25 * atr, price * 0.001);
  const pivots: number[] = [];
  for (let i = 2; i < rows.length - 2; i++) {
    const c = rows[i],
      neighbors = rows.slice(i - 2, i + 3).filter((v) => v !== c);
    if (neighbors.every((b) => b.low > c.low)) pivots.push(c.low);
    if (neighbors.every((b) => b.high < c.high)) pivots.push(c.high);
  }
  const clusters: { value: number; hits: number }[] = [];
  for (const value of pivots.sort((a, b) => a - b)) {
    const group = clusters.at(-1);
    if (group && value - group.value <= gap) {
      group.value = (group.value * group.hits + value) / (group.hits + 1);
      group.hits++;
    } else clusters.push({ value, hits: 1 });
  }
  return {
    below: clusters
      .filter((x) => x.value < price)
      .slice(-3)
      .reverse(),
    above: clusters.filter((x) => x.value > price).slice(0, 3),
  };
}
export type Zones = ReturnType<typeof zones>;
export type Notice = {
  time: number;
  title: string;
  body: string;
  price: number;
  fa?: { title: string; body: string };
};
export type Dashboard = {
  symbol: string;
  settings: Settings;
  states: Record<Side, State>;
  metrics: Record<Frame, Metrics>;
  zones: Zones;
  bars: History;
  forming: Partial<Record<Frame, Bar>>;
  asOf: number;
  price: number;
  status: string;
  reason?: string;
  profile: import("./accounts.ts").Profile;
  bot: boolean;
  chatSuffix?: string;
  telegram: boolean;
  delivery: "Off" | "Sent" | "Failed" | "Configured";
  showHelp: boolean;
  history: Notice[];
};
export type Result = {
  side: Side;
  start: number;
  end: number;
  count: number;
  trades: { time: number; entry: number; exit: number; net: number }[];
  winRate: number | null;
  total: number;
  drawdown: number;
};
