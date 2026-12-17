import type { Language } from "./accounts.ts";
import {
  levels,
  reading,
  explain,
  type Notice,
  type Options,
  type Side,
  type Zones,
} from "./model.ts";
import type { Frame, Metrics, Stage } from "./engine.ts";
export const stages: Record<Stage, string> = {
  Watching: "در انتظار شکست",
  Breakout: "شکست سطح",
  Retest: "پولبک",
  Confirmed: "تأیید الگو",
  Invalidated: "ابطال الگو",
  Expired: "پایان مهلت",
};
export const direction = (side: Side) => (side === "Long" ? "لانگ" : "شورت");
export function description(
  side: Side,
  stage: Stage,
  s: Options,
  lang: Language,
) {
  if (lang === "en") return explain(side, stage, s);
  const r = levels(s, side),
    up = side === "Long",
    reverse = up ? "زیر" : "بالای";
  return {
    Watching: `منتظر بسته شدن یک کندل قوی یک‌ساعته با حجم کافی ${up ? "بالای" : "زیر"} ${r.trigger.toFixed(2)} تتر هستیم.`,
    Breakout: `سطح شکسته شد. حالا منتظر پولبک با حجم کمتر به محدودهٔ ${r.low.toFixed(2)} تا ${r.high.toFixed(2)} تتر هستیم.`,
    Retest: `قیمت به سطح برگشت. منتظر تشکیل ${up ? "کف بالاتر و شکست سقف قبلی" : "سقف پایین‌تر و شکست کف قبلی"} با قدرت و حجم بیشتر هستیم.`,
    Confirmed: `الگو کامل شد. اگر کندل یک‌ساعته ${reverse} ${r.stop.toFixed(2)} تتر بسته شود، الگو باطل می‌شود. جهت حرکت بعدی قطعی نیست.`,
    Expired: "مهلت تأیید تمام شد. باید دوباره سطح شکسته شود.",
    Invalidated: `کندل یک‌ساعته ${reverse} ${r.stop.toFixed(2)} تتر بسته شد و الگو دیگر معتبر نیست.`,
  }[stage];
}
export function summary(m: Record<Frame, Metrics>, lang: Language) {
  if (lang === "en") return reading(m);
  const h = m["1h"],
    q = m["15m"];
  return (
    (h.close > h.ema20 && h.hist > 0
      ? "در نمودار یک‌ساعته خریداران دست بالا را دارند."
      : h.close < h.ema20 && h.hist < 0
        ? "در نمودار یک‌ساعته فشار فروش بیشتر است."
        : "قیمت و قدرت حرکت در نمودار یک‌ساعته هم‌جهت نیستند.") +
    " " +
    (q.hist > 0
      ? "در کوتاه‌مدت قدرت خریداران بیشتر است."
      : q.hist < 0
        ? "در کوتاه‌مدت قدرت فروشندگان بیشتر است."
        : "حرکت کوتاه‌مدت خنثی است.") +
    (h.rsi >= 70 || h.rsi <= 30
      ? " حرکت یک‌ساعته شدید بوده، ولی برگشت قیمت قطعی نیست."
      : "")
  );
}
export function nearby(m: Record<Frame, Metrics>, z: Zones, lang: Language) {
  const a = z.below[0]?.value.toFixed(2),
    b = z.above[0]?.value.toFixed(2);
  return (
    summary(m, lang) +
    (lang === "fa"
      ? ` نزدیک‌ترین حمایت ${a ?? "نامشخص"} و مقاومت ${b ?? "نامشخص"}.`
      : ` Nearby support ${a ?? "unknown"}, resistance ${b ?? "unknown"}.`)
  );
}
export const localize = (n: Notice, lang: Language): Notice => ({
  time: n.time,
  price: n.price,
  title: lang === "fa" ? (n.fa?.title ?? n.title) : n.title,
  body: lang === "fa" ? (n.fa?.body ?? n.body) : n.body,
});
