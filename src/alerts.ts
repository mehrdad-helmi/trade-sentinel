import { decimal, initialPair } from "./pairs.ts";
import { i18n, type Language } from "./i18n.ts";
import { distance, pnl, type Settings } from "./model.ts";
export function crossingsByType(
  s: Settings,
  price: number,
  prev?: number,
  resetRisk = false,
  lang: Language = "en",
) {
  const { t } = i18n(lang);
  const notices: { title: string; category: "price" | "risk" }[] = [];
  if (prev != null)
    for (const level of s.prices) {
      if (prev < level && price >= level)
        notices.push({ category: "price", title: t("alert.up", { level }) });
      if (prev > level && price <= level)
        notices.push({ category: "price", title: t("alert.down", { level }) });
    }
  const p = s.position;
  if (p) {
    const gap = distance(p, price),
      before = resetRisk || prev == null ? Infinity : distance(p, prev);
    if (gap <= 0 && before > 0)
      notices.push({ category: "risk", title: t("alert.reached") });
    else if (gap > 0 && gap <= s.warning && before > s.warning)
      notices.push({
        category: "risk",
        title: t("alert.warning", { gap: gap.toFixed(2) }),
      });
  }
  return notices;
}
export const changes = (...args: Parameters<typeof crossingsByType>) =>
  crossingsByType(...args).map((n) => n.title);
export function risk(
  s: Settings,
  price: number,
  lang: Language = "en",
  symbol = initialPair,
) {
  const { t } = i18n(lang, symbol);
  const p = s.position;
  if (!p) return "";
  const gap = distance(p, price);
  return gap <= 0
    ? t("risk.reached")
    : t("risk.gap", {
        side: t(p.side),
        gap: gap.toFixed(2),
        delta: decimal(pnl(p, price * 1.01) - pnl(p, price)),
      });
}
