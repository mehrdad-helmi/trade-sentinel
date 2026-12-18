import { decimal, initialPair } from "./pairs.ts";
import { i18n, type Language } from "./i18n.ts";
import {
  levels,
  type Notice,
  type Options,
  type Side,
  type Zones,
} from "./model.ts";
import type { Frame, Metrics, Stage, State } from "./engine.ts";
export function description(
  side: Side,
  stage: Stage | State,
  s: Options,
  lang: Language,
  symbol = initialPair,
) {
  const r = levels(s, side),
    up = side === "Long",
    { t } = i18n(lang, symbol);
  if (typeof stage !== "string" && stage.stage === "Invalidated") {
    const event = stage.invalidation;
    if (!event) return t("setup.missing");
    const time = new Date(event.time * 1000).toLocaleString(i18n(lang).locale, {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const price = (n: number) => "\u2066" + decimal(n) + "\u2069";
    return t(
      event.stop === undefined ? "setup.historical" : "setup.invalidated",
      {
        time,
        price: price(event.price),
        reverse: t(up ? "below" : "above"),
        stop: event.stop === undefined ? "" : price(event.stop),
      },
    );
  }
  const name = typeof stage === "string" ? stage : stage.stage;
  return t(`desc.${name}`, {
    dir: t(up ? "above" : "below"),
    reverse: t(up ? "below" : "above"),
    pattern: t(up ? "pattern.up" : "pattern.down"),
    trigger: decimal(r.trigger),
    low: decimal(r.low),
    high: decimal(r.high),
    stop: decimal(r.stop),
  });
}
export function summary(m: Record<Frame, Metrics>, lang: Language) {
  const h = m["1h"],
    q = m["15m"],
    { t } = i18n(lang);
  return [
    t(
      h.close > h.ema20 && h.hist > 0
        ? "trend.up"
        : h.close < h.ema20 && h.hist < 0
          ? "trend.down"
          : "trend.mixed",
    ),
    t(
      q.hist > 0
        ? "momentum.up"
        : q.hist < 0
          ? "momentum.down"
          : "momentum.flat",
    ),
    h.rsi >= 70 || h.rsi <= 30 ? t("stretched") : "",
  ]
    .filter(Boolean)
    .join(" ");
}
export function nearby(m: Record<Frame, Metrics>, z: Zones, lang: Language) {
  const { t } = i18n(lang);
  return (
    summary(m, lang) +
    " " +
    t("nearby", {
      a: z.below[0] ? decimal(z.below[0].value) : t("unknown"),
      b: z.above[0] ? decimal(z.above[0].value) : t("unknown"),
    })
  );
}
// Older stored notices may only have English text.
export const localize = (n: Notice, lang: Language): Notice => ({
  time: n.time,
  price: n.price,
  title: lang === "fa" ? (n.fa?.title ?? n.title) : n.title,
  body: lang === "fa" ? (n.fa?.body ?? n.body) : n.body,
});
