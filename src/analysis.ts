import { study, type Studies } from "./studies.ts";
import { horizons, series } from "./lens.ts";
import {
  indicators,
  periods,
  replay,
  backtest,
  type Frame,
  type History,
  type Metrics,
} from "./engine.ts";
import type { Side, Options } from "./model.ts";
import type { Workspace } from "./workspaces.ts";

export type Strategy = Pick<Workspace, "states" | "asOf"> & {
  uid: number;
  settings: Options;
};
export type Scan = {
  symbol: string;
  bars: History;
  now: number;
  strategies: Strategy[];
};
export type Job = Scan | { test: Parameters<typeof backtest> };

// A rolling window is keyed by its close. Recompute only changed intervals,
// retaining exactly the same 360-bar seed used by historical replay.
export function analyzer() {
  const latest = new Map<string, { time: number; metrics: Metrics }>();
  const computed = new Map<string, Studies>();
  return ({ symbol, bars, now, strategies }: Scan) => {
    const metrics = {} as Record<Frame, Metrics>;
    const memo = new Map<string, Metrics>();
    for (const f of Object.keys(periods) as Frame[]) {
      const key = symbol + ":" + f,
        time = bars[f].at(-1)!.time;
      let entry = latest.get(key);
      if (entry?.time !== time) {
        entry = { time, metrics: indicators(bars[f], periods[f]) };
        latest.set(key, entry);
        if (latest.size > 2400) latest.delete(latest.keys().next().value!);
      }
      metrics[f] = entry.metrics;
      memo.set(f + ":" + time, entry.metrics);
    }
    const studies: Studies = { ...computed.get(symbol) };
    for (const f of horizons) {
      const rows = series(bars, f);
      if (rows?.length && studies[f]?.bar.time !== rows.at(-1)?.time)
        studies[f] = study(rows, f, bars["1d"]);
    }
    computed.set(symbol, studies);
    if (computed.size > 256) computed.delete(computed.keys().next().value!);
    const results = strategies.map(({ uid, settings: s, states, asOf }) => {
      const resume = asOf > 0 && now >= asOf && now - asOf < 48 * 3600;
      function run(side: Side) {
        if (
          resume &&
          asOf >=
            Math.max(
              bars["1h"].at(-1)!.time + 3600,
              bars["15m"].at(-1)!.time + 900,
            )
        )
          return { state: states[side], events: [] };
        return replay(
          bars,
          now,
          s.level,
          resume ? states[side] : undefined,
          resume ? asOf : undefined,
          side,
          s,
          (frame, rows) => {
            const key = frame + ":" + rows.at(-1)!.time;
            if (!memo.has(key)) memo.set(key, indicators(rows, periods[frame]));
            return memo.get(key)!;
          },
        );
      }
      return { uid, resume, Long: run("Long"), Short: run("Short") };
    });
    return { metrics, results, studies };
  };
}
export type Analysis = ReturnType<ReturnType<typeof analyzer>>;
