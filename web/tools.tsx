import { useCopy, post } from "./account";
import { description } from "../src/locale";
import { useState } from "react";
import {
  type Settings,
  type Dashboard,
  type Result,
  type Position,
  sign,
  pnl,
  distance,
  levels,
} from "../src/model";
export const fmt = (v: number) =>
  !Number.isFinite(v)
    ? "—"
    : v.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
function field(
  name: string,
  title: string,
  value?: number,
  min = 0,
  max = 1e9,
  required = true,
) {
  return (
    <label>
      {title}
      <input
        dir="ltr"
        type="number"
        step="any"
        {...{ name, min, max, required }}
        defaultValue={value}
      />
    </label>
  );
}
export function SettingsPanel({ s, done }: { s: Settings; done: () => void }) {
  const { t, errorText } = useCopy();
  const [active, setActive] = useState(!!s.position),
    [error, setError] = useState("");
  const p = s.position;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget),
          n = (key: string) => Number(form.get(key));
        try {
          await post("settings", {
            level: n("level"),
            support: n("support"),
            hours: n("hours"),
            body: n("body"),
            volume: n("volume"),
            summary: n("summary"),
            warning: n("warning"),
            startup: form.has("startup"),
            prices: String(form.get("prices"))
              .trim()
              .replace(/[۰-۹٠-٩]/g, (x) => String(x.charCodeAt(0) % 16))
              .replaceAll("٫", ".")
              .split(/[,،\s]+/)
              .filter(Boolean)
              .map(Number),
            position: active
              ? {
                  side: form.get("side"),
                  entry: n("entry"),
                  size: n("size"),
                  margin: n("margin"),
                  leverage: n("leverage"),
                  liquidation: n("liquidation"),
                }
              : null,
          });
          done();
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <div className="cards">
        <article>
          <h3>{t("My position", "موقعیت من")}</h3>
          <label className="inline">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />{" "}
            {t("Monitor an open position", "پایش موقعیت باز")}
          </label>
          <p>
            {t(
              "Copy these numbers from ETH/USDT in Nobitex. Update them manually after any change. Turning monitoring off and saving removes this position.",
              "مقادیر را از موقعیت اتریوم به تتر در نوبیتکس وارد کنید و پس از هر تغییر به‌روز کنید. با غیرفعال کردن پایش و ذخیره، اطلاعات موقعیت از برنامه حذف می‌شود.",
            )}
          </p>
          {active && (
            <div className="form">
              <label>
                {t("Direction", "جهت معامله")}
                <select name="side" required defaultValue={p?.side ?? ""}>
                  <option value="" disabled>
                    {t("Select direction", "انتخاب جهت")}
                  </option>
                  <option value="Short">{t("Short", "شورت")}</option>
                  <option value="Long">{t("Long", "لانگ")}</option>
                </select>
              </label>
              {field(
                "entry",
                t("Entry price · USDT", "قیمت ورود · تتر"),
                p?.entry,
              )}
              {field(
                "size",
                t("Full size · ETH", "مقدار تعهد · اتریوم"),
                p?.size,
              )}
              {field(
                "margin",
                t("Margin · USDT", "وجه تضمین · تتر"),
                p?.margin,
              )}
              {field(
                "leverage",
                t("Leverage ×", "ضریب ×"),
                p?.leverage,
                1,
                125,
              )}
              {field(
                "liquidation",
                t("Exchange liquidation price", "قیمت لیکویید در صرافی"),
                p?.liquidation,
              )}
            </div>
          )}
          <p>
            {t(
              "Use the full ETH amount. Leverage is already reflected in size. The exchange may use a different price for liquidation.",
              "کل مقدار تعهد را به اتریوم وارد کنید. ضریب در حجم لحاظ شده است. صرافی ممکن است برای لیکویید کردن از قیمت معیار دیگری استفاده کند.",
            )}
          </p>
        </article>
        <article>
          <h3>{t("Alerts & reports", "هشدارها و گزارش‌ها")}</h3>
          <label>
            {t(
              "Price crossings in either direction",
              "هشدار عبور قیمت در هر دو جهت",
            )}
            <input
              dir="ltr"
              name="prices"
              defaultValue={s.prices.join(", ")}
              placeholder={t(
                "Separate prices with commas",
                "قیمت‌ها را با ویرگول جدا کنید",
              )}
            />
          </label>
          <p>
            {t(
              "Up to 20 prices. Crossings use sampled prices and can miss brief spikes.",
              "حداکثر ۲۰ قیمت وارد کنید. ممکن است نوسان‌های کوتاه بین دو بررسی ثبت نشوند.",
            )}
          </p>
          <div className="form">
            {field(
              "warning",
              t("Liquidation warning %", "آستانهٔ هشدار لیکویید · درصد"),
              s.warning,
              0.1,
              100,
            )}
            <label>
              {t("Market summary", "خلاصهٔ بازار")}
              <select name="summary" defaultValue={s.summary}>
                {[0, 15, 30, 60, 240, 1440].map((x) => (
                  <option key={x} value={x}>
                    {x ? x + t(" min", " دقیقه") : t("Off", "خاموش")}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="inline">
            <input name="startup" type="checkbox" defaultChecked={s.startup} />{" "}
            {t(
              "Send Telegram on startup",
              "ارسال پیام تلگرام هنگام راه‌اندازی سرور",
            )}
          </label>
          <p>
            {t(
              "Your linked chat receives alerts without your entry, size, margin or profit.",
              "قیمت ورود، حجم، وجه تضمین و سود شما در پیام‌های تلگرام ارسال نمی‌شوند.",
            )}
          </p>
        </article>
        <article className="wide">
          <h3>{t("Strategy settings", "تنظیمات استراتژی")}</h3>
          <p>
            {t(
              "Resistance is the ceiling buyers need to break. Support is the floor sellers need to break. Changing these rules rebuilds both setups from available recent candles, without sending old alerts.",
              "مقاومت سقفی است که خریداران باید بشکنند و حمایت کفی است که فروشندگان باید بشکنند. تغییر این تنظیمات هر دو سناریو را با کندل‌های اخیر بازسازی می‌کند. هشدارهای قبلی ارسال نمی‌شوند.",
            )}
          </p>
          <div className="form">
            {field(
              "level",
              t("Long resistance", "مقاومت برای لانگ"),
              s.level || undefined,
            )}
            {field(
              "support",
              t("Short support", "حمایت برای شورت"),
              s.support || undefined,
            )}
            {field(
              "volume",
              t("Minimum volume × average", "حداقل حجم نسبت به میانگین"),
              s.volume,
              0.1,
              20,
            )}
            {field(
              "body",
              t("Minimum candle body %", "حداقل درصد بدنهٔ کندل"),
              s.body,
              0,
              100,
            )}
            {field(
              "hours",
              t("Hours to confirm", "مهلت تأیید به ساعت"),
              s.hours,
              1,
              48,
            )}
          </div>
          <p>
            {t(
              "Higher volume and body thresholds filter out smaller moves. Retest and cancellation prices scale with the levels. Editing these levels does not edit your price alerts.",
              "با افزایش حداقل حجم و اندازهٔ بدنه، حرکت‌های ضعیف‌تر حذف می‌شوند. محدودهٔ پولبک و سطح ابطال متناسب با حمایت و مقاومت تغییر می‌کنند. هشدارهای قیمت مستقل‌اند.",
            )}
          </p>
          {error && (
            <p role="alert" className="bad">
              {errorText(error)}
            </p>
          )}
          <button className="primary">
            {t("Save settings", "ذخیرهٔ تنظیمات")}
          </button>
        </article>
      </div>
    </form>
  );
}
export function PositionPanel({ d, p }: { d: Dashboard; p: Position }) {
  const { t, lang, sideText, stageText } = useCopy();
  const [lev, setLev] = useState(1),
    [budget, setBudget] = useState(""),
    [target, setTarget] = useState(""),
    [liq, setLiq] = useState("");
  const current = pnl(p, d.price),
    gap = distance(p, d.price);
  const side = p.side === "Short" ? "Long" : "Short",
    r = levels(d.settings, side);
  const favorable = p.side === "Short" ? d.zones.below : d.zones.above;
  const rows = [
    { name: t("Close now", "بستن در قیمت فعلی"), v: d.price },
    ...favorable.map((z, i) => ({
      name:
        (p.side === "Short"
          ? t("Support ", "حمایت ")
          : t("Resistance ", "مقاومت ")) +
        (i + 1),
      v: z.value,
    })),
    {
      name: t("Break even before costs", "سربه‌سر پیش از هزینه‌ها"),
      v: p.entry,
    },
    { name: t("Opposite trigger", "سطح فعال‌سازی جهت مخالف"), v: r.trigger },
    {
      name: t("Warning boundary", "آستانهٔ هشدار"),
      v: p.liquidation / (1 - (sign(p.side) * d.settings.warning) / 100),
    },
  ];
  const amount = Number(budget),
    exit = Number(target),
    limit = Number(liq),
    size = (amount * lev) / d.price,
    delta = sign(side) * (exit - d.price) * size;
  const valid = amount > 0 && exit > 0 && Number.isFinite(delta),
    validLiq = limit > 0 && sign(side) * (d.price - limit) > 0;
  return (
    <>
      <article className="wide">
        <section>
          <h3>
            {sideText(p.side)} · {p.size} {t("ETH at", "اتریوم با ورود")}{" "}
            {fmt(p.entry)} · {p.leverage}×
          </h3>
          <b className={current < 0 ? "bad" : "ok"}>
            {fmt(current)} USDT · {fmt((100 * current) / p.margin)}
            {t("% of margin", "٪ از وجه تضمین")}
          </b>
        </section>
        <p>
          {gap <= 0
            ? t(
                "The entered liquidation level has been reached. Check the exchange before relying on any scenarios.",
                "قیمت به سطح لیکویید ثبت‌شده رسیده است. ابتدا وضعیت صرافی را بررسی کنید.",
              )
            : (p.side === "Short"
                ? t(
                    "A rise hurts your short. A drop reduces losses or adds profit.",
                    "رشد قیمت به ضرر شورت است. با افت قیمت، زیان کمتر یا سود بیشتر می‌شود.",
                  )
                : t(
                    "A drop hurts your long. A rise reduces losses or adds profit.",
                    "افت قیمت به ضرر لانگ است. با رشد قیمت، زیان کمتر یا سود بیشتر می‌شود.",
                  )) +
              t(
                " Each 10 USDT move changes gross profit by ",
                " هر ۱۰ تتر تغییر قیمت، سود و زیان ناخالص را به این میزان تغییر می‌دهد · ",
              ) +
              fmt(p.size * 10) +
              t(" USDT.", " تتر.")}
        </p>
        <b className={gap <= d.settings.warning ? "bad" : ""}>
          {fmt(Math.max(0, gap))}
          {t("% to entered liquidation at", "٪ فاصله تا لیکویید در")}{" "}
          {fmt(p.liquidation)} {t("· Margin", "· وجه تضمین")} {fmt(p.margin)}{" "}
          USDT
        </b>
        {gap > 0 && (
          <>
            <h3>{t("What if I close?", "اگر موقعیتم را ببندم چه می‌شود؟")}</h3>
            <p>
              {t(
                "These are comparison prices. Previous turning points can fail. The opposite trigger alone cannot confirm a reversal.",
                "این قیمت‌ها برای مقایسه هستند. ممکن است حمایت یا مقاومت شکسته شود. رسیدن به سطح فعال‌سازی جهت مخالف به‌تنهایی برگشت روند را تأیید نمی‌کند.",
              )}
            </p>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>{t("Reference", "مبنای مقایسه")}</th>
                    <th>{t("Exit price", "قیمت خروج")}</th>
                    <th>{t("Profit / loss", "سود و زیان")}</th>
                    <th>{t("Change vs now", "تفاوت با اکنون")}</th>
                    <th>{t("Margin left", "ماندهٔ وجه تضمین")}</th>
                    <th>{t("To liquidation", "فاصله تا لیکویید")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .filter(
                      (x) =>
                        x.v > 0 && Number.isFinite(x.v) && distance(p, x.v) > 0,
                    )
                    .map((x) => (
                      <tr key={x.name}>
                        <td>{x.name}</td>
                        {[
                          x.v,
                          pnl(p, x.v),
                          pnl(p, x.v) - current,
                          p.margin + pnl(p, x.v),
                        ].map((v, i) => (
                          <td key={i} className={v < 0 ? "bad" : ""}>
                            {fmt(v)}
                          </td>
                        ))}
                        <td>{fmt(distance(p, x.v))}%</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <p>
              {t(
                "USDT estimates for the full position before fees, borrowing costs and slippage. Liquidation distance uses the manually entered price. Actual account values can differ.",
                "برآوردها برای کل موقعیت و به تتر هستند. کارمزد، هزینهٔ تمدید و لغزش قیمت لحاظ نشده است. فاصله تا لیکویید بر اساس قیمت واردشده محاسبه می‌شود و ممکن است با صرافی فرق داشته باشد.",
              )}
            </p>
          </>
        )}
      </article>
      {gap > 0 && (
        <article className="wide">
          <h3>
            {t("Separate decision · Switch to", "تغییر جهت به")}{" "}
            {sideText(side)}
            {t("?", "؟")}
          </h3>
          <p>
            {stageText(d.states[side].stage)} ·{" "}
            {description(side, d.states[side].stage, d.settings, lang)}{" "}
            {t("Closing now would realize", "نتیجهٔ بستن موقعیت در این لحظه")}{" "}
            {fmt(current)}{" "}
            {t(
              "USDT before costs. Staying flat leaves no further ETH exposure.",
              "تتر پیش از هزینه‌هاست. اگر موقعیت جدیدی باز نکنید، تغییرات بعدی اتریوم روی این معامله اثری ندارد.",
            )}
          </p>
          <p>
            {t("Simulate a new", "شبیه‌سازی موقعیت جدید")} {sideText(side)}{" "}
            {t(
              "at the current price. Enter the new margin, a future price and optionally the new liquidation price.",
              "در قیمت فعلی. وجه تضمین جدید و یک قیمت احتمالی برای آینده را وارد کنید. اگر صرافی قیمت لیکویید جدید را نشان می‌دهد، آن را هم وارد کنید.",
            )}
          </p>
          <div className="form">
            {[
              [
                t("New margin · USDT", "وجه تضمین جدید · تتر"),
                budget,
                setBudget,
              ],
              [t("Future price", "قیمت فرضی آینده"), target, setTarget],
              [
                t("New liquidation · optional", "قیمت لیکویید جدید · اختیاری"),
                liq,
                setLiq,
              ],
            ].map(([label, v, fn]) => (
              <label key={String(label)}>
                {String(label)}
                <input
                  dir="ltr"
                  type="number"
                  min="0"
                  step="any"
                  value={String(v)}
                  onChange={(e) => (fn as (v: string) => void)(e.target.value)}
                />
              </label>
            ))}
            <label>
              {t("Leverage ×", "ضریب ×")}
              <select value={lev} onChange={(e) => setLev(+e.target.value)}>
                {[1, 2, 3, 4, 5, 6, 8, 10].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          {valid && (
            <div className="stage">
              {validLiq && sign(side) * (exit - limit) <= 0 ? (
                t(
                  "This path reaches the new liquidation level first.",
                  "قیمت ابتدا به سطح لیکویید جدید می‌رسد.",
                )
              ) : (
                <>
                  {t("New gross P/L", "سود و زیان ناخالص جدید")} {fmt(delta)}{" "}
                  {t("USDT · Combined", "تتر · مجموع دو معامله")}{" "}
                  {fmt(current + delta)}{" "}
                  {t(
                    "USDT · A 1% adverse move costs",
                    "تتر · زیان با حرکت یک درصدی خلاف جهت",
                  )}{" "}
                  {fmt(amount * lev * 0.01)} USDT.
                </>
              )}
              <br />
              {validLiq
                ? fmt(Math.abs(limit / d.price - 1) * 100) +
                  t("% to new liquidation.", "٪ تا لیکویید جدید فاصله دارید.")
                : t(
                    "New liquidation risk unknown. Supply a valid price on the adverse side.",
                    "ریسک لیکویید موقعیت جدید نامشخص است. قیمت معتبر در جهت زیان وارد کنید.",
                  )}
              {amount > p.margin + current
                ? t(
                    " This exceeds the estimated remaining margin.",
                    " این مبلغ از ماندهٔ تخمینی وجه تضمین بیشتر است.",
                  )
                : ""}
            </div>
          )}
          <p>
            {t(
              "Hypothetical leverage only. Your exchange may offer different limits. A trade could be liquidated before reaching the selected price.",
              "ضریب فرضی است و سقف مجاز صرافی ممکن است متفاوت باشد. احتمال دارد موقعیت پیش از رسیدن به قیمت انتخابی لیکویید شود.",
            )}
          </p>
        </article>
      )}
    </>
  );
}
export function Backtest() {
  const { t, stamp, errorText, sideText } = useCopy();
  const [result, set] = useState<Result>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  return (
    <article>
      <h3>{t("Historical test", "بک‌تست استراتژی")}</h3>
      <p>
        {t(
          "Replay your saved rules on closed candles. Enter at the next 15-minute open after confirmation and exit after a fixed time. One trade at a time, using 1× exposure. Costs apply on both entry and exit.",
          "قوانین ذخیره‌شده روی کندل‌های بسته‌شده اجرا می‌شوند. ورود در قیمت باز شدن کندل ۱۵ دقیقه‌ای بعد از تأیید و خروج پس از زمان تعیین‌شده انجام می‌شود. در هر لحظه یک معامله با ضریب یک شبیه‌سازی می‌شود و هزینهٔ ورود و خروج محاسبه می‌شود.",
        )}
      </p>
      <form
        onChange={() => set(undefined)}
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          wait(true);
          fail("");
          set(undefined);
          try {
            set(
              await post("backtest", {
                side: f.get("side"),
                days: Number(f.get("days")),
                hold: Number(f.get("hold")),
                cost: Number(f.get("cost")),
              }),
            );
          } catch (e) {
            fail((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        <fieldset disabled={busy} className="form">
          <label>
            {t("Direction", "جهت معامله")}
            <select name="side">
              <option value="Long">{t("Long", "لانگ")}</option>
              <option value="Short">{t("Short", "شورت")}</option>
            </select>
          </label>
          <label>
            {t("Days requested", "تعداد روزهای درخواستی")}
            <select name="days">
              <option>3</option>
              <option>7</option>
              <option>14</option>
            </select>
          </label>
          <label>
            {t("Hours held", "مدت نگهداری به ساعت")}
            <select name="hold" defaultValue="4">
              {[1, 4, 8, 12, 24].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {field(
            "cost",
            t("Fees + slippage per side %", "درصد کارمزد و لغزش هر سمت"),
            0.2,
            0,
            5,
          )}
          <button className="primary">
            {busy
              ? t("Replaying…", "در حال اجرای آزمون…")
              : t("Run test", "اجرای بک‌تست")}
          </button>
        </fieldset>
      </form>
      {error && <p className="bad">{errorText(error)}</p>}
      {result && (
        <>
          <h3>
            {sideText(result.side)} · {result.count}{" "}
            {t("confirmations ·", "تأیید ·")} {result.trades.length}{" "}
            {t("completed trades", "معاملهٔ بسته‌شده")}
          </h3>
          <p>
            {t("Actual coverage", "بازهٔ واقعی")} {stamp(result.start)} –{" "}
            {stamp(result.end)} {t("Tehran ·", "تهران ·")}{" "}
            {((result.end - result.start) / 86400).toFixed(2)}{" "}
            {t(
              "days. Exchange history may be shorter than requested. Overlapping and unfinished trades are excluded.",
              "روز. ممکن است داده‌های صرافی محدودتر از بازهٔ درخواستی باشد. معاملات هم‌پوشان و ناتمام حذف شده‌اند.",
            )}
          </p>
          {result.winRate === null ? (
            <p>
              {t(
                "No completed trades. There is no performance estimate.",
                "معامله‌ای بسته نشده است. امکان برآورد عملکرد وجود ندارد.",
              )}
            </p>
          ) : (
            <>
              <div className="stage">
                {t("Profitable trades", "نرخ برد")} {fmt(result.winRate)}
                {t("% · Compounded return", "٪ · بازده مرکب")}{" "}
                {fmt(result.total)}
                {t(
                  "% · Largest decline between closed trades",
                  "٪ · بیشترین افت سرمایه بین معاملات بسته‌شده",
                )}{" "}
                {fmt(result.drawdown)}%
              </div>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>{t("Opened", "زمان ورود")}</th>
                      <th>{t("Entry", "ورود")}</th>
                      <th>{t("Exit", "خروج")}</th>
                      <th>{t("Return after costs", "بازده خالص")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.trades.map((t) => (
                      <tr key={t.time}>
                        <td>{stamp(t.time)}</td>
                        <td>{fmt(t.entry)}</td>
                        <td>{fmt(t.exit)}</td>
                        <td>{fmt(t.net)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
      <p>
        {t(
          "Small samples can mislead. Fixed levels chosen today introduce hindsight bias. This test excludes financing, liquidation and price moves within a trade. Past outcomes do not predict your next trade.",
          "نمونهٔ کوچک می‌تواند گمراه‌کننده باشد. انتخاب سطوح امروز برای گذشته باعث سوگیری می‌شود. هزینهٔ تأمین مالی، لیکویید شدن و نوسان درون معامله محاسبه نمی‌شوند. عملکرد گذشته تضمین معاملهٔ بعدی نیست.",
        )}
      </p>
    </article>
  );
}
