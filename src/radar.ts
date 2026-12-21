import { catalog } from "./workspaces.ts";
export type RadarRow = {
  symbol: string;
  price: number;
  change: number;
  range: number;
  volume: number;
  spread: number | null;
  move: number | null;
};
export function rank(stats: Record<string, any>, old: RadarRow[]) {
  const prev = new Map(old.map((r) => [r.symbol, r.price]));
  const out: RadarRow[] = [];
  for (const [name, x] of Object.entries(stats)) {
    const [pair] = catalog({ [name]: x });
    if (!pair || !pair[1]) continue;
    const symbol = pair[0],
      scale = name.toLowerCase().endsWith("-rls") ? 10 : 1;
    const price = Number(x.latest) / scale,
      change = Number(x.dayChange),
      range = (100 * (Number(x.dayHigh) - Number(x.dayLow))) / (price * scale),
      volume = Number(x.volumeDst) / scale;
    const bid = Number(x.bestBuy),
      ask = Number(x.bestSell);
    if (
      ![price, range, change, volume].every(Number.isFinite) ||
      price <= 0 ||
      range < 0 ||
      volume <= 0
    )
      continue;
    const last = prev.get(symbol);
    out.push({
      symbol,
      price,
      range,
      change,
      volume,
      move: last ? 100 * (price / last - 1) : null,
      spread: ask >= bid && bid > 0 ? (100 * (ask - bid)) / bid : null,
    });
  }
  return out.sort((a, b) => b.range - a.range);
}
export function depth(raw: any, time: number) {
  if (!Array.isArray(raw?.bids) || !Array.isArray(raw.asks)) return;
  const sum = (x: string[][]) =>
    x.slice(0, 10).reduce((a, r) => a + Number(r[1]), 0);
  const a = sum(raw.asks),
    b = sum(raw.bids),
    bid = Number(raw.bids[0]?.[0]),
    ask = Number(raw.asks[0]?.[0]);
  if (!(a + b > 0 && bid > 0 && ask >= bid && Number.isFinite(a + b + ask)))
    return;
  return {
    time,
    spread: (100 * (ask - bid)) / bid,
    imbalance: (100 * (b - a)) / (a + b),
  };
}
