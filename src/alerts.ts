import { distance, pnl, type Settings } from "./model.ts";
export function changes(
  s: Settings,
  price: number,
  prev?: number,
  resetRisk = false,
  fa = false,
) {
  const notices: string[] = [];
  if (prev != null)
    for (const level of s.prices) {
      if (prev < level && price >= level)
        notices.push(
          fa ? "عبور صعودی از " + level : "Crossed up through " + level,
        );
      if (prev > level && price <= level)
        notices.push(
          fa ? "عبور نزولی از " + level : "Crossed down through " + level,
        );
    }
  const p = s.position;
  if (p) {
    const gap = distance(p, price),
      before = resetRisk || prev == null ? Infinity : distance(p, prev);
    if (gap <= 0 && before > 0)
      notices.push(
        fa
          ? "قیمت به سطح لیکویید ثبت‌شده رسید. همین حالا وضعیت را در صرافی بررسی کنید."
          : "Reported liquidation level reached. Verify your position on the exchange now.",
      );
    else if (gap > 0 && gap <= s.warning && before > s.warning)
      notices.push(
        fa
          ? "هشدار لیکویید شدن · فاصله تا قیمت ثبت‌شده " +
              gap.toFixed(2) +
              "٪ است. قیمت معیار صرافی را بررسی کنید."
          : "Liquidation warning · " +
              gap.toFixed(2) +
              "% to the entered level. Verify the exchange price.",
      );
  }
  return notices;
}
export function risk(s: Settings, price: number) {
  const p = s.position;
  if (!p) return "";
  const gap = distance(p, price);
  return gap <= 0
    ? "Your entered liquidation level has been reached. Check the exchange."
    : p.side +
        " · " +
        gap.toFixed(2) +
        "% to your entered liquidation level. A 1% rise changes gross P/L by " +
        (pnl(p, price * 1.01) - pnl(p, price)).toFixed(2) +
        " USDT.";
}
