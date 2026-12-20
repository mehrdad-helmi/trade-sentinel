import { expect, it } from "vitest";
import { mixed } from "../web/bidi";
import { risk } from "../src/alerts";
import { defaults } from "../src/model";
import { description } from "../src/locale";

const isolate = (s: string) => "\u2066" + s + "\u2069";
it.each([
  ["بدنهٔ صعودی", "18% / 60%"],
  ["حجم", "0.18116× / 1.57×"],
  ["پولبک", "1,588.46–1,599.05"],
  ["زیان", "−11.443 USDT"],
  ["زمان", "۰۸:۰۰"],
  ["نسبت", "۱٫۵٪"],
  ["بازار", "1K_SHIB/USDT"],
  ["بالای", "EMA 20"],
  ["بازده", "-8.4407%"],
])("keeps %s and %s in separate directional runs", (label, value) => {
  const input = label + " " + value + ".";
  const result = mixed(input);
  expect(result).toBe(label + " " + isolate(value) + ".");
  expect(mixed(result)).toBe(result);
});
it("preserves English and protects signed amounts in Persian risk messages", () => {
  expect(mixed("Short · 0.35 ETH at 1,515.00 · 4×")).toBe(
    "Short · 0.35 ETH at 1,515.00 · 4×",
  );
  const warning = risk(
    {
      ...defaults(1500),
      position: {
        entry: 1500,
        side: "Short",
        size: 1,
        leverage: 2,
        margin: 750,
        liquidation: 2100,
      },
    },
    1500,
    "fa",
  );
  expect(mixed(warning)).toContain(isolate("-15.000 USDT"));
});
it("preserves existing direction boundaries in saved invalidation details", () => {
  const message = description(
    "Long",
    {
      stage: "Invalidated",
      invalidation: { price: 1460.21, stop: 1463.54, time: 3600 },
    },
    defaults(1473.36),
    "fa",
  );
  expect(mixed(message)).toContain(isolate("1460.21"));
  expect(mixed(message)).not.toContain("\u2066\u2066");
});
