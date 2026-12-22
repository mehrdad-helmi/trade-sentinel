import { initialPair } from "./pairs.ts";
import { request } from "./transport.ts";
import type { Database } from "./database.ts";
import { parse, periods, type Frame, type History } from "./engine.ts";
export const frames = Object.keys(periods) as Frame[];
export async function fetchBars(
  f: Frame,
  to: number,
  count = 360,
  symbol = initialPair,
  minimum = 215,
) {
  const step = periods[f],
    url = new URL("https://apiv2.nobitex.ir/market/udf/history");
  url.search = new URLSearchParams({
    symbol,
    resolution: step === 86400 ? "D" : String(step / 60),
    countback: String(count),
    to: String(to),
  }).toString();
  const raw = await request(url);
  if (raw.s === "no_data" && count === 500) return [];
  return parse(raw, step, to, count === 500 ? 1 : minimum);
}
export function archive(db: Database) {
  const last = new Map<string, number>();
  async function tail(symbol: string, f: Frame, before: number, limit: number) {
    const rows = await db.all<History[Frame][number]>(
      "SELECT time,open,high,low,close,volume FROM candles WHERE symbol=$1 AND frame=$2 AND time<$3 ORDER BY time DESC LIMIT $4",
      symbol,
      f,
      before,
      limit,
    );
    const gap = rows.findIndex(
      (b, i) => i > 0 && b.time + periods[f] !== rows[i - 1].time,
    );
    return rows.slice(0, gap < 0 ? rows.length : gap).reverse();
  }
  return {
    tail,
    async record(h: History, symbol = initialPair) {
      const changes = frames.filter(
        (f) => h[f]?.length && h[f].at(-1)!.time !== last.get(symbol + ":" + f),
      );
      if (!changes.length) return;
      await db.transaction(async () => {
        for (const f of changes) {
          const previous = last.get(symbol + ":" + f) ?? 0;
          const rows = h[f].filter((b) => b.time >= previous - periods[f]);
          await db.query(
            `INSERT INTO candles SELECT $1,$2,b.* FROM jsonb_to_recordset($3) AS b(time integer,open float8,high float8,low float8,close float8,volume float8)
ON CONFLICT(symbol,frame,time) DO UPDATE SET open=excluded.open,high=excluded.high,low=excluded.low,close=excluded.close,volume=excluded.volume`,
            symbol,
            f,
            JSON.stringify(rows),
          );
          await db.query(
            "DELETE FROM candles WHERE symbol=$1 AND frame=$2 AND time<$3",
            symbol,
            f,
            h[f].at(-1)!.time - Math.max(21 * 86400, 360 * periods[f]),
          );
        }
      });
      for (const f of changes) last.set(symbol + ":" + f, h[f].at(-1)!.time);
    },
    async read(h: History, symbol = initialPair) {
      const result = { ...h };
      for (const f of ["15m", "1h"] as const) {
        const start = h[f][0].time;
        const older = await tail(symbol, f, start, 2000);
        if (older.length && older.at(-1)!.time + periods[f] === start)
          result[f] = older.concat(h[f]);
      }
      return result;
    },
  };
}

export function mergeBars(
  previous: History[Frame],
  fresh: History[Frame],
  step: number,
) {
  if (!fresh.length) throw Error("Empty update");
  const old = previous.filter((b) => b.time < fresh[0].time);
  if (old.length && old.at(-1)!.time + step !== fresh[0].time)
    throw Error("Candle gap");
  return old.concat(fresh).slice(-360);
}
export async function extend(
  h: History,
  end: number,
  days: number,
  symbol = initialPair,
) {
  const history = { ...h };
  for (const f of ["15m", "1h"] as const) {
    let bars = history[f];
    const step = periods[f];
    while (bars[0].time > end - days * 86400 - 360 * step) {
      const older = await fetchBars(f, bars[0].time - 1, 500, symbol);
      if (!older.length) break;
      if (older.at(-1)!.time + step !== bars[0].time)
        throw Error("Gap in historical candles");
      bars = older.concat(bars);
    }
    history[f] = bars;
  }
  return history;
}
