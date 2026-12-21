import { analyzer } from "../src/analysis.ts";
import { periods, type History } from "../src/engine.ts";
import { decision } from "../src/decisions.ts";
import { horizons } from "../src/lens.ts";
const scan = analyzer();
const now = Date.UTC(2026, 1, 1) / 1000;
function history(t: number): History {
  return Object.fromEntries(
    Object.entries(periods).map(([f, step]) => [
      f,
      Array.from({ length: 360 }, (_, i) => {
        const time = (Math.floor(t / step) - 360 + i) * step,
          close = 100 + Math.cos(time / step) * 4;
        return {
          time,
          open: close - 0.5,
          close,
          high: close + 2,
          low: close - 1,
          volume: 10 + (i % 6),
        };
      }),
    ]),
  ) as History;
}
for (const [phase, t] of [
  ["cold", now],
  ["cached", now + 10],
  ["5m", now + 300],
] as const) {
  const bars = history(t),
    start = performance.now(),
    cpu = process.cpuUsage();
  for (let i = 0; i < 20; i++) {
    const { studies } = scan({ symbol: "S" + i, bars, now: t, strategies: [] });
    for (let u = 0; u < 2; u++)
      for (const f of horizons) {
        const x = studies[f];
        if (x)
          for (const side of ["Long", "Short"] as const)
            decision(x, studies, side);
      }
  }
  const used = process.cpuUsage(cpu);
  console.log(
    phase,
    Math.round(performance.now() - start),
    "ms wall",
    Math.round((used.user + used.system) / 1000),
    "ms CPU",
    Math.round(process.memoryUsage().rss / 1048576),
    "MiB RSS",
  );
}
