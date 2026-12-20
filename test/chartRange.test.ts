import { expect, it } from "vitest";
import { initialRange } from "../web/chartRange";

it("keeps the first Tehran date tick inside the hourly chart without dropping the latest bars", () => {
  const bars = Array.from({ length: 105 }, (_, i) => ({
    time: Date.UTC(2026, 0, 1, 21) / 1000 + i * 3600,
  }));
  expect(initialRange(bars)).toEqual({ from: 18, to: 110 });
  expect(initialRange(bars.slice(0, 81))).toEqual({ from: 0, to: 86 });
  expect(initialRange(bars.map(({ time }) => ({ time: time * 4 })))).toEqual({
    from: 24,
    to: 110,
  });
});
