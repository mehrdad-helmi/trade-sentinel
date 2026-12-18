// Initial market for new accounts and the migration target for pre-market data.
export const initialPair = "ETHUSDT";
export function pair(symbol: string) {
  const quote = symbol.endsWith("USDT") ? "USDT" : "IRT";
  const base = symbol.slice(0, -quote.length);
  return { base, quote, label: base + "/" + quote };
}
export const validSymbol = (s: unknown): s is string =>
  typeof s === "string" && /^[A-Z0-9_]{1,24}(USDT|IRT)$/.test(s);
export function precision(n: number) {
  return n === 0 || !Number.isFinite(n)
    ? 2
    : Math.min(14, Math.max(2, 4 - Math.floor(Math.log10(Math.abs(n)))));
}
export const decimal = (n: number) => n.toFixed(precision(n));
