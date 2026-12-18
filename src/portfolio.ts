import {
  distance,
  pnl,
  type Position,
  type Mode,
  type Notice,
  type Options,
} from "./model.ts";
import type { Stage } from "./engine.ts";
import { pair } from "./pairs.ts";
export type Prefs = {
  mode: Mode;
  volume: number;
  hours: number;
  body: number;
  quietStart: number;
  quietEnd: number;
  cooldown: number;
  digest: number;
};
export const standard: Prefs = {
  mode: "Manual",
  volume: 1.5,
  hours: 12,
  body: 60,
  quietStart: 0,
  quietEnd: 0,
  cooldown: 5,
  digest: 0,
};
export function quiet(p: Prefs, now: number) {
  const h = Math.floor((now + 12600) / 3600) % 24;
  return p.quietStart <= p.quietEnd
    ? h >= p.quietStart && h < p.quietEnd
    : h >= p.quietStart || h < p.quietEnd;
}
export type Row = {
  symbol: string;
  star: boolean;
  active: boolean;
  asOf: number;
  position?: Position | null;
  price?: number;
  series: number[];
  prices: number[];
  warning: number;
  long?: Stage;
  short?: Stage;
  support?: number;
  level?: number;
  muted?: boolean;
};
export type MessageRow = Notice & {
  id: number;
  symbol: string;
  read: boolean;
  severity: "critical" | "info" | "important";
};
export type Summary = {
  uid: number;
  rows: Row[];
  messages: MessageRow[];
  prefs: Prefs;
  admin: boolean;
};
export function portfolio(rows: Row[]) {
  const totals = new Map<
    string,
    { margin: number; profit: number; missing: number; count: number }
  >();
  const positions = rows
    .flatMap((r) => {
      const p = r.position;
      if (!p) return [];
      const unit = pair(r.symbol).quote;
      const total = totals.get(unit) ?? {
        margin: 0,
        profit: 0,
        missing: 0,
        count: 0,
      };
      total.margin += p.margin;
      total.count++;
      const profit = r.price ? pnl(p, r.price) : null;
      if (profit === null) total.missing++;
      else total.profit += profit;
      totals.set(unit, total);
      return [
        {
          ...r,
          position: p,
          profit,
          gap: r.price ? distance(p, r.price) : null,
        },
      ];
    })
    .sort((a, b) => (a.gap ?? Infinity) - (b.gap ?? Infinity));
  return { totals: [...totals], positions };
}
export type Saved = {
  average: number;
  factor: number | null;
  reward: number | null;
  id: number;
  symbol: string;
  time: number;
  side: string;
  config: Options;
  days: number;
  hold: number;
  cost: number;
  stop: number;
  target: number;
  split: boolean;
  start: number;
  end: number;
  total: number;
  drawdown: number;
  count: number;
  winRate: number | null;
  sample?: number;
};
