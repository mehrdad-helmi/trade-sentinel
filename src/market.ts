import { initialPair } from "./pairs.ts";
import { request } from "./transport.ts";
import type { DatabaseSync } from "node:sqlite";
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
export function archive(db: DatabaseSync) {
  const schema =
    "CREATE TABLE IF NOT EXISTS candles(symbol TEXT,frame TEXT,time INTEGER,open REAL,high REAL,low REAL,close REAL,volume REAL,PRIMARY KEY(symbol,frame,time))";
  const columns = db.prepare("PRAGMA table_info(candles)").all();
  if (columns.length && !columns.some((c) => c.name === "symbol")) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec("ALTER TABLE candles RENAME TO candles_legacy;" + schema);
      db.prepare(
        "INSERT INTO candles SELECT ?,frame,time,open,high,low,close,volume FROM candles_legacy",
      ).run(initialPair);
      db.exec("DROP TABLE candles_legacy; COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  } else db.exec(schema);
  const insert = db.prepare(
    "INSERT OR REPLACE INTO candles VALUES(?,?,?,?,?,?,?,?)",
  );
  const load = db.prepare(
    "SELECT time,open,high,low,close,volume FROM candles WHERE symbol=? AND frame=? AND time<? ORDER BY time DESC LIMIT ?",
  );
  const clean = db.prepare(
    "DELETE FROM candles WHERE symbol=? AND frame=? AND time<?",
  );
  const last = new Map<string, number>();
  function tail(symbol: string, f: Frame, before: number, limit: number) {
    const rows = load.all(symbol, f, before, limit) as History[Frame];
    const gap = rows.findIndex(
      (b, i) => i > 0 && b.time + periods[f] !== rows[i - 1].time,
    );
    return rows.slice(0, gap < 0 ? rows.length : gap).reverse();
  }
  return {
    tail,
    record(h: History, symbol = initialPair) {
      const changes = frames.filter(
        (f) => h[f]?.length && h[f].at(-1)!.time !== last.get(symbol + ":" + f),
      );
      if (!changes.length) return;
      db.exec("BEGIN");
      try {
        for (const f of changes) {
          const previous = last.get(symbol + ":" + f) ?? 0;
          for (const b of h[f])
            if (b.time >= previous - periods[f])
              insert.run(
                symbol,
                f,
                b.time,
                b.open,
                b.high,
                b.low,
                b.close,
                b.volume,
              );
          const t = h[f].at(-1)!.time;
          clean.run(symbol, f, t - Math.max(21 * 86400, 360 * periods[f]));
        }
        db.exec("COMMIT");
        for (const f of changes) last.set(symbol + ":" + f, h[f].at(-1)!.time);
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    read(h: History, symbol = initialPair) {
      const result = { ...h };
      for (const f of ["15m", "1h"] as const) {
        const start = h[f][0].time;
        const older = tail(symbol, f, start, 2000);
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
