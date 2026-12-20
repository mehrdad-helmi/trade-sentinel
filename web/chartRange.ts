import type { Bar } from "../src/engine";

export const tehranOffset = 3.5 * 3600;

export function initialRange(bars: Pick<Bar, "time">[]) {
  let from = Math.max(0, bars.length - 81);
  // A midnight tick near the left edge can lose its first digit on phones.
  // Leave six hourly bars of space before that tick, even on half-hour feeds.
  if (from && bars[1].time - bars[0].time === 3600) {
    const hour = new Date(
      (bars[from].time + tehranOffset) * 1000,
    ).getUTCHours();
    if (hour <= 2 || hour > 18) from = Math.max(0, from - ((hour + 6) % 24));
  }
  return { from, to: bars.length + 5 };
}
