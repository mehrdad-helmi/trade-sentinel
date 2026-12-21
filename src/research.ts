import { type Bar, type History, simulateExit } from "./engine.ts";
import {
  horizons,
  clocks,
  methods,
  series,
  mean,
  deviation,
  type Horizon,
  type Plan,
} from "./lens.ts";
import { study, type Studies } from "./studies.ts";
import { decision } from "./decisions.ts";
import { sign, type Side } from "./model.ts";
type Trade = {
  start: number;
  end: number;
  net: number;
  mae: number;
  mfe: number;
  regime: string;
};
function equity(nums: number[]) {
  let value = 1,
    peak = 1,
    dd = 0;
  for (const n of nums) {
    value *= Math.max(0, 1 + n / 100);
    peak = Math.max(value, peak);
    dd = Math.max(dd, 1 - value / peak);
  }
  return { total: (value - 1) * 100, dd: dd * 100 };
}
export function measures(rows: Trade[], duration: number) {
  const n = rows.length,
    x = rows.map((t) => t.net),
    { total, dd } = equity(x),
    avg = mean(x);
  const downside = Math.sqrt(mean(x.map((v) => Math.min(0, v) ** 2))),
    sd = deviation(x),
    loss = -x.filter((v) => v < 0).reduce((a, b) => a + b, 0);
  let streak = 0,
    worst = 0,
    seed = 91;
  for (const v of x) {
    streak = v < 0 ? streak + 1 : 0;
    worst = Math.max(worst, streak);
  }
  const bootstrap = Array.from(
    { length: 300 },
    () =>
      equity(
        x.map(() => {
          seed = (seed * 16807) % 2147483647;
          return x[Math.floor((seed / 2147483647) * n)];
        }),
      ).dd,
  ).sort((a, b) => a - b);
  const ratio = (a: number, b: number) =>
    b && Number.isFinite(a / b) ? a / b : null;
  return {
    n,
    total,
    dd,
    win: ratio(100 * x.filter((v) => v > 0).length, n),
    expectancy: n ? avg : null,
    factor: ratio(
      x.filter((v) => v > 0).reduce((a, b) => a + b, 0),
      loss,
    ),
    sharpe: ratio(avg, sd),
    sortino: ratio(avg, downside),
    calmar:
      duration >= 90 * 86400
        ? ratio(100 * ((1 + total / 100) ** (31536000 / duration) - 1), dd)
        : null,
    recovery: ratio(total, dd),
    mae: mean(rows.map((t) => t.mae)),
    mfe: mean(rows.map((t) => t.mfe)),
    streak: worst,
    hours: mean(rows.map((t) => (t.end - t.start) / 3600)),
    mc95: n >= 10 ? bootstrap[284] : null,
  };
}
export type Experiment = {
  history: History;
  frame: Horizon;
  plan: Plan;
  cost: number;
  funding: number;
  side: Side;
  start: number;
  end: number;
  hold: number;
};
export function compare({
  history,
  frame,
  plan,
  cost,
  funding,
  side,
  start,
  end,
  hold,
}: Experiment) {
  const feeds = horizons.map((f) => ({
    f,
    bars: series(history, f).filter((b) => b.time + clocks[f] <= end),
    index: 0,
  }));
  const bars = feeds.find((v) => v.f === frame)!.bars,
    step = clocks[frame],
    k = sign(side);
  const studies: Studies = {};
  const tests = ["ensemble", ...methods].map((name) => ({
    name,
    rows: [] as Trade[],
    free: 0,
  }));
  // Bounded rolling evaluation. Each study receives only data closed at that instant.
  const first = Math.max(
    35,
    bars.length - 300,
    bars.findIndex((b) => b.time >= start),
  );
  if (!bars[first] || bars[first].time < start) return;
  const begin = bars[first].time;
  const cut = [0, 0.4, 0.6, 0.8, 1].map(
    (n) => begin + Math.floor((n * (end - begin)) / step) * step,
  );
  for (let i = first; i < bars.length; i++) {
    const time = bars[i].time;
    for (const feed of feeds) {
      const { f, bars: b } = feed;
      while (feed.index < b.length && b[feed.index].time + clocks[f] <= time)
        feed.index++;
      const last = b[feed.index - 1];
      if (!last || last.time + 2 * clocks[f] <= time) {
        delete studies[f];
        continue;
      }
      if (studies[f]?.bar.time !== last.time)
        studies[f] = study(
          b.slice(Math.max(0, feed.index - 360), feed.index),
          f,
          history["1d"],
        );
    }
    const x = studies[frame];
    if (!x) continue;
    const d = decision(x, studies, side, plan);
    if (!d.matched.length) continue;
    const entry = bars[i].open;
    if (k * (entry - d.stop) <= 0 || k * (d.objective - entry) <= 0) continue;
    const count = Math.max(1, Math.ceil((hold * 3600) / step));
    const path = bars.slice(i, i + count);
    const exit = simulateExit(path, count, entry, side, {
      split: false,
      stop: Math.abs(1 - d.stop / entry) * 100,
      target: Math.abs(1 - d.objective / entry) * 100,
    });
    if (!exit) continue;
    const finish = exit.time - 900 + step;
    if (cut.some((c) => time < c && finish > c)) continue;
    const moves = path
      .filter((b) => b.time < finish)
      .flatMap((b) => [
        k * (b.high / entry - 1) * 100,
        k * (b.low / entry - 1) * 100,
      ]);
    const net =
      k * (exit.exit / entry - 1) * 100 -
      cost * (1 + exit.exit / entry) -
      (funding * (finish - time)) / 86400;
    for (const test of tests) {
      if (
        test.free > time ||
        !(test.name === "ensemble"
          ? d.ready
          : d.matched.some((v) => v === test.name))
      )
        continue;
      test.rows.push({
        start: time,
        end: finish,
        net,
        regime: x.regime,
        mae: Math.min(0, ...moves),
        mfe: Math.max(0, ...moves),
      });
      test.free = finish;
    }
  }
  // Choose using preceding trades only, then evaluate on the next untouched block.
  const walk = cut.slice(1, -1).map((from, i) => {
    const trained = tests
      .map((t) => ({ t, x: t.rows.filter((r) => r.end <= from) }))
      .filter((v) => v.x.length >= 5)
      .sort(
        (a, b) => mean(b.x.map((t) => t.net)) - mean(a.x.map((t) => t.net)),
      );
    const best = trained[0]?.t;
    const sample =
      best?.rows.filter((t) => t.start >= from && t.end <= cut[i + 2]) ?? [];
    return {
      from,
      name: best?.name,
      n: sample.length,
      total: equity(sample.map((t) => t.net)).total,
    };
  });
  return {
    begin,
    end,
    frame,
    walk,
    results: tests.map(({ name, rows }) => ({
      name,
      ...measures(rows, end - begin),
      holdout: measures(
        rows.filter((t) => t.start >= cut[3]),
        end - cut[3],
      ),
      regimes: [...new Set(rows.map((r) => r.regime))].map((r) => ({
        name: r,
        ...measures(
          rows.filter((x) => x.regime === r),
          end - begin,
        ),
      })),
    })),
  };
}
export type Comparison = ReturnType<typeof compare>;
