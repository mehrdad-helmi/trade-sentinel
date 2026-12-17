import type { DatabaseSync } from "node:sqlite";
import { parse, periods, type Frame, type History } from "./engine.ts";
export const frames = Object.keys(periods) as Frame[];
export async function fetchBars(f: Frame, to: number, count = 360) {
  const step = periods[f],
    url = new URL("https://apiv2.nobitex.ir/market/udf/history");
  url.search = new URLSearchParams({
    symbol: "ETHUSDT",
    resolution: step === 86400 ? "D" : String(step / 60),
    countback: String(count),
    to: String(to),
  }).toString();
  const res = await fetch(url, { signal: AbortSignal.timeout(8500) });
  if (!res.ok) throw Error("Nobitex HTTP " + res.status);
  const raw = await res.json();
  if (raw.s === "no_data" && count === 500) return [];
  return parse(raw, step, to, count === 500 ? 1 : 215);
}
export function archive(db: DatabaseSync) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS candles(frame TEXT,time INTEGER,open REAL,high REAL,low REAL,close REAL,volume REAL,PRIMARY KEY(frame,time))",
  );
  const insert = db.prepare(
    "INSERT OR REPLACE INTO candles VALUES(?,?,?,?,?,?,?)",
  );
  const load = db.prepare(
    "SELECT time,open,high,low,close,volume FROM candles WHERE frame=? AND time<? ORDER BY time DESC LIMIT 2000",
  );
  const clean = db.prepare("DELETE FROM candles WHERE time<?");
  let last = 0;
  return {
    record(h: History) {
      const t = h["15m"].at(-1)!.time;
      if (t === last) return;
      db.exec("BEGIN");
      try {
        for (const f of ["15m", "1h"] as const)
          for (const b of h[f])
            if (b.time >= last - 3600)
              insert.run(f, b.time, b.open, b.high, b.low, b.close, b.volume);
        clean.run(t - 21 * 86400);
        db.exec("COMMIT");
        last = t;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    read(h: History) {
      const result = { ...h };
      for (const f of ["15m", "1h"] as const) {
        const rows = load.all(f, h[f][0].time) as History[Frame];
        const gap = rows.findIndex(
          (b, i) => b.time + periods[f] !== (i ? rows[i - 1] : h[f][0]).time,
        );
        result[f] = rows
          .slice(0, gap < 0 ? rows.length : gap)
          .reverse()
          .concat(h[f]);
      }
      return result;
    },
  };
}
export async function extend(h: History, end: number, days: number) {
  const history = { ...h };
  for (const f of ["15m", "1h"] as const) {
    let bars = history[f];
    const step = periods[f];
    while (bars[0].time > end - days * 86400 - 360 * step) {
      const older = await fetchBars(f, bars[0].time - 1, 500);
      if (!older.length) break;
      if (older.at(-1)!.time + step !== bars[0].time)
        throw Error("Gap in historical candles");
      bars = older.concat(bars);
    }
    history[f] = bars;
  }
  return history;
}
