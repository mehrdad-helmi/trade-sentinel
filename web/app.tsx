import { Account, Telegram, useCopy, post } from "./account";
import { description, summary } from "../src/locale";
import type { Profile } from "../src/accounts";
import type { ReactNode } from "react";
import { defaults, distance, pnl } from "../src/model";
import { risk } from "../src/alerts";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Radar,
  Bell,
  BellRing,
  Check,
  ChevronRight,
  Settings,
  Activity,
  History as HistoryIcon,
  ChartCandlestick,
} from "lucide-react";
import { io } from "socket.io-client";
import {
  type Dashboard,
  type Side,
  type Notice,
  directions,
  levels,
  sign,
} from "../src/model";
import type { Frame, Metrics } from "../src/engine";
import { SettingsPanel, PositionPanel, Backtest, fmt } from "./tools";
import { Chart } from "./chart";
import "./style.css";

function useColumns() {
  const { t } = useCopy();
  const columns: [keyof Metrics, string, string][] = [
    [
      "close",
      t("Close", "بسته شدن"),
      t(
        "Last finished candle price. A candle summarizes one time interval.",
        "قیمت بسته شدن آخرین کندل. هر کندل تغییرات قیمت در یک بازه را نشان می‌دهد.",
      ),
    ],
    [
      "rsi",
      "RSI 14",
      t(
        "Strength of recent moves from 0 to 100. Above 70 or below 30 can mean a stretched move, without guaranteeing a reversal.",
        "شاخص قدرت نسبی بین صفر و صد است. بالای ۷۰ یا زیر ۳۰ می‌تواند نشانهٔ اشباع خرید یا فروش باشد، ولی تضمین برگشت نیست.",
      ),
    ],
    [
      "macd",
      "MACD",
      t(
        "Fast minus slow moving average. Positive values put the fast average above the slow one.",
        "اختلاف میانگین متحرک سریع و کند. عدد مثبت یعنی میانگین سریع بالاتر است.",
      ),
    ],
    [
      "signal",
      t("Signal", "خط سیگنال"),
      t(
        "Smoothed MACD used as its comparison line.",
        "میانگین هموارشدهٔ مکدی برای مقایسه با خط اصلی.",
      ),
    ],
    [
      "hist",
      "MACD Δ",
      t(
        "MACD minus its signal line. Positive values favor upward momentum, negative values favor downward momentum.",
        "اختلاف مکدی و خط سیگنال. مقدار مثبت نشان‌دهندهٔ مومنتوم صعودی و مقدار منفی نشانهٔ مومنتوم نزولی است.",
      ),
    ],
    ...([20, 50, 200] as const).map(
      (n) =>
        [
          "ema" + n,
          "EMA " + n,
          t(
            "Average over " +
              n +
              " bars that gives more weight to recent prices. Trading above it favors buyers.",
            "میانگین متحرک نمایی " +
              n +
              " کندلی به قیمت‌های اخیر وزن بیشتری می‌دهد. قرار گرفتن قیمت بالای آن به نفع خریداران است.",
          ),
        ] as [keyof Metrics, string, string],
    ),
    [
      "atr",
      "ATR 14",
      t(
        "Average recent range in USDT. Larger swings increase the risk of hitting a liquidation level in either direction.",
        "میانگین دامنهٔ واقعی نوسان به تتر. نوسان بیشتر احتمال رسیدن به قیمت لیکویید را در هر دو جهت بالا می‌برد.",
      ),
    ],
    [
      "vwap",
      "VWAP",
      t(
        "Average price weighted by volume since Tehran midnight. Shown through 1h only.",
        "میانگین موزون قیمت بر اساس حجم از نیمه‌شب به وقت تهران. برای تایم‌فریم یک‌ساعته و پایین‌تر.",
      ),
    ],
    [
      "relative",
      t("Volume ×", "حجم نسبی"),
      t(
        "Volume divided by the previous 20 bars’ average. 1.5 means 50% higher activity.",
        "نسبت حجم به میانگین ۲۰ کندل قبلی. عدد ۱٫۵ یعنی حجم ۵۰ درصد بیشتر است.",
      ),
    ],
    [
      "body",
      t("Body ratio", "نسبت بدنه"),
      t(
        "How much of the high-to-low range was covered between open and close. Direction matters too.",
        "نسبت اندازهٔ بدنهٔ کندل به کل دامنهٔ آن. جهت کندل هم مهم است.",
      ),
    ],
    [
      "lower",
      t("BB low", "باند پایینی بولینگر"),
      t(
        "Lower volatility band, two standard deviations below the 20-bar average.",
        "دو انحراف معیار پایین‌تر از میانگین ۲۰ کندل.",
      ),
    ],
    [
      "upper",
      t("BB high", "باند بالایی بولینگر"),
      t(
        "Upper volatility band, two standard deviations above the 20-bar average. A touch alone does not confirm a turn.",
        "دو انحراف معیار بالاتر از میانگین ۲۰ کندل. لمس باند به‌تنهایی برگشت را تأیید نمی‌کند.",
      ),
    ],
    [
      "fib50",
      t("Fib 50%", "فیبوناچی ۵۰٪"),
      t(
        "Midpoint of the last 50 bars’ range. A reference price only.",
        "نقطهٔ میانی دامنهٔ ۵۰ کندل اخیر، فقط برای مقایسه.",
      ),
    ],
    [
      "fib618",
      t("Fib 61.8%", "فیبوناچی ۶۱٫۸٪"),
      t(
        "Price 61.8% down from the 50-bar high toward the low. A possible reaction area.",
        "سطح اصلاح ۶۱٫۸ درصد از سقف ۵۰ کندل اخیر به سمت کف. یکی از نواحی احتمالی واکنش قیمت.",
      ),
    ],
    [
      "divergence",
      t("Bearish divergence", "واگرایی منفی"),
      t(
        "Price made a higher peak while RSI made a lower peak. Buyers may be weakening.",
        "قیمت سقف بالاتر و شاخص قدرت نسبی سقف پایین‌تر ساخته است. احتمال ضعف خریداران وجود دارد.",
      ),
    ],
    [
      "bullish",
      t("Bullish divergence", "واگرایی مثبت"),
      t(
        "Price made a lower low while RSI made a higher low. Sellers may be weakening.",
        "قیمت کف پایین‌تر و شاخص قدرت نسبی کف بالاتر ساخته است. احتمال ضعف فروشندگان وجود دارد.",
      ),
    ],
  ];
  return columns;
}
function Technical({
  d,
  select,
}: {
  d: Dashboard;
  select: (f: Frame) => void;
}) {
  const columns = useColumns(),
    { t } = useCopy();
  return (
    <>
      <article>
        <h3>{t("Timeframe overview", "نمای کلی تایم‌فریم‌ها")}</h3>
        <p>
          {t(
            "Closed bars only · Scroll horizontally for all values. Select an interval to update the chart.",
            "فقط کندل‌های بسته‌شده · برای دیدن همهٔ مقادیر جدول را افقی جابه‌جا کنید. برای تغییر نمودار، تایم‌فریم را انتخاب کنید.",
          )}
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>{t("Interval", "تایم‌فریم")}</th>
                {columns.map(([key, name, tip]) => (
                  <th key={key} title={tip}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Object.entries(d.metrics).map(([f, m]) => (
                <tr key={f}>
                  <td>
                    <button onClick={() => select(f as Frame)}>{f}</button>
                  </td>
                  {columns.map(([key, , tip]) => {
                    const v = m[key];
                    return (
                      <td
                        key={key}
                        title={tip}
                        className={
                          key === "hist" ? (m.hist > 0 ? "ok" : "bad") : ""
                        }
                      >
                        {typeof v === "boolean"
                          ? v
                            ? t("Yes", "بله")
                            : t("No", "خیر")
                          : v == null
                            ? "—"
                            : fmt(v)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </>
  );
}
function Setup({ d, side }: { d: Dashboard; side: Side }) {
  const { t, lang, sideText, stageText, stamp } = useCopy();
  const s = d.settings,
    r = levels(s, side),
    state = d.states[side],
    h = d.metrics["1h"],
    q = d.metrics["15m"],
    last = d.bars["1h"].at(-1)!,
    up = side === "Long",
    k = sign(side),
    bull = h.close > last.open;
  const checks: [string, string, boolean][] = [
    [
      t("Hourly close", "بسته شدن یک‌ساعته"),
      fmt(h.close) + (up ? " > " : " < ") + fmt(r.trigger),
      k * (h.close - r.trigger) > 0,
    ],
    [
      t("Volume · 1h", "حجم یک‌ساعته"),
      fmt(h.relative) + "× / " + s.volume + "×",
      h.relative >= s.volume,
    ],
    [
      t("Body · 1h", "بدنهٔ یک‌ساعته"),
      (bull ? t("Up ", "صعودی ") : t("Down ", "نزولی ")) +
        Math.round(100 * h.body) +
        "% / " +
        s.body +
        "%",
      h.body >= s.body / 100 && k * (h.close - last.open) > 0,
    ],
    [
      "RSI · 15m",
      fmt(q.rsi) + " / " + (up ? "50–70" : "30–50"),
      up ? q.rsi >= 50 && q.rsi <= 70 : q.rsi >= 30 && q.rsi <= 50,
    ],
    ["MACD Δ · 15m", fmt(q.hist), k * q.hist > 0],
    [
      (up ? t("Above", "بالای") : t("Below", "زیر")) + " EMA 20 · 15m",
      fmt(q.ema20),
      k * (q.close - q.ema20) > 0,
    ],
    [
      up
        ? t(t("Bearish divergence", "واگرایی منفی"), "واگرایی منفی")
        : t(t("Bullish divergence", "واگرایی مثبت"), "واگرایی مثبت"),
      (up ? q.divergence : q.bullish)
        ? t("Detected", "دیده شد")
        : t("None", "ندارد"),
      !(up ? q.divergence : q.bullish),
    ],
  ];
  return (
    <>
      <div className="stage">
        <label>
          {sideText(side)} ·{" "}
          {up ? t("PRICE RISE", "رشد قیمت") : t("PRICE FALL", "افت قیمت")}
        </label>
        <h2>{stageText(state.stage)}</h2>
        {description(side, state.stage, s, lang)}
        {state.started && (
          <div>
            {t("Expires ", "پایان مهلت · ")}
            {stamp(state.started + s.hours * 3600)}
          </div>
        )}
      </div>
      <label>{t("LATEST CLOSED BARS", "آخرین کندل‌های بسته‌شده")}</label>
      {checks.map(([name, value, ok]) => (
        <section className="row" key={name}>
          {ok ? (
            <Check size={16} className="ok" />
          ) : (
            <ChevronRight size={16} color="#aeb6c5" />
          )}
          {name}
          <span className="spacer" />
          <small dir="ltr">{value}</small>
        </section>
      ))}
      <p>
        {t("Revisit", "پولبک")} {fmt(r.low)}–{fmt(r.high)} ·{" "}
        {t("Cancel on hourly close", "ابطال با بسته شدن کندل یک‌ساعته")}{" "}
        {up ? t("below", "زیر") : t("above", "بالای")} {fmt(r.stop)}.{" "}
        {t(
          "Checks show current values. Confirmation also requires the steps in order.",
          "این مقادیر مربوط به آخرین کندل‌ها هستند. برای تأیید، ترتیب مراحل هم مهم است.",
        )}
      </p>
    </>
  );
}
function Alerts({ d }: { d: Dashboard }) {
  const { t, fa, stamp, errorText } = useCopy();
  const [message, set] = useState(""),
    [busy, wait] = useState(false);
  return (
    <article>
      <section>
        <b>{t("Signal history", "تاریخچهٔ سیگنال‌ها")}</b>
        <small>
          {t("Telegram", "تلگرام")} ·{" "}
          {fa
            ? (
                {
                  Off: "خاموش",
                  Sent: "ارسال شد",
                  Failed: "ناموفق",
                  Configured: "متصل",
                } as Record<string, string>
              )[d.delivery]
            : d.delivery}
        </small>
      </section>
      <div className="history">
        {!d.history.length && (
          <p>
            {t(
              "No changes yet. Price alerts work independently of the setup.",
              "هنوز تغییری ثبت نشده است. هشدار قیمت مستقل از الگو عمل می‌کند.",
            )}
          </p>
        )}
        {d.history.map((n, i) => (
          <details key={i}>
            <summary>
              {n.title} · {fmt(n.price)}
              <small>{stamp(n.time)}</small>
            </summary>
            <p>{n.body}</p>
          </details>
        ))}
      </div>
      <button
        className="selected"
        disabled={busy || !d.telegram}
        onClick={async () => {
          wait(true);
          try {
            await post("test", {});
            set(
              t(
                "Telegram accepted the test message.",
                "تلگرام پیام آزمایشی را دریافت کرد.",
              ),
            );
          } catch (e) {
            set(errorText((e as Error).message));
          } finally {
            wait(false);
          }
        }}
      >
        {busy
          ? t("Sending…", "در حال ارسال…")
          : t("Test Telegram", "تست تلگرام")}
      </button>
      <p role="status">
        {d.telegram
          ? message
          : t(
              "Connect Telegram in Settings.",
              "در تنظیمات به تلگرام وصل شوید.",
            )}
      </p>
    </article>
  );
}
function Market({
  d,
  technical,
  configure,
}: {
  d: Dashboard;
  technical: boolean;
  configure: () => void;
}) {
  const columns = useColumns(),
    { t, fa, lang, stamp, sideText, stageText } = useCopy();
  const [frame, select] = useState<Frame>("1h"),
    [side, choose] = useState<Side>("Long"),
    [live, toggle] = useState(true);
  const f = d.forming[frame],
    bars = d.bars[frame],
    m = d.metrics[frame],
    r = levels(d.settings, side);
  const delta = 100 * (d.price / r.level - 1);
  return (
    <>
      <section className="title">
        <div>
          <label>{t("NOBITEX / ETHEREUM", "نوبیتکس / اتریوم")}</label>
          <h1 dir="ltr">
            ETH <span>/ USDT</span> &nbsp; {fmt(d.price)}
          </h1>
          <small>
            {fmt(delta)}
            {t("% from", "٪ فاصله تا")}{" "}
            {side === "Long"
              ? t("resistance", "مقاومت")
              : t("support", "حمایت")}{" "}
            {t("at", "در قیمت")} {fmt(r.level)}
          </small>
        </div>
        <small>
          {stamp(d.asOf)} · {t("Tehran", "تهران")}
        </small>
      </section>
      {!technical && (
        <article className="brief">
          <b>{t("What’s happening", "وضعیت بازار")}</b>
          <p>{summary(d.metrics, lang)}</p>
          {directions.map((dir) => (
            <p key={dir}>
              <strong>
                {sideText(dir)} · {stageText(d.states[dir].stage)}
              </strong>{" "}
              &nbsp; {description(dir, d.states[dir].stage, d.settings, lang)}
            </p>
          ))}
          {d.settings.position ? (
            <b>
              {fa
                ? distance(d.settings.position, d.price) <= 0
                  ? "قیمت به سطح لیکویید ثبت‌شده رسیده است. صرافی را بررسی کنید."
                  : sideText(d.settings.position.side) +
                    " · فاصله تا لیکویید " +
                    fmt(distance(d.settings.position, d.price)) +
                    "٪ است. رشد یک درصدی قیمت، سود و زیان ناخالص را به این میزان تغییر می‌دهد · " +
                    fmt(
                      pnl(d.settings.position, d.price * 1.01) -
                        pnl(d.settings.position, d.price),
                    ) +
                    " تتر"
                : risk(d.settings, d.price)}
            </b>
          ) : (
            <button className="primary" onClick={configure}>
              {t("Add my position", "ثبت موقعیت من")}
            </button>
          )}
        </article>
      )}
      <div className="grid">
        <article>
          <section>
            <b>{t("Price & volume", "قیمت و حجم معاملات")}</b>
            <div>
              {(Object.keys(d.bars) as Frame[]).map((x) => (
                <button
                  key={x}
                  className={frame === x ? "selected" : ""}
                  onClick={() => select(x)}
                >
                  {x}
                </button>
              ))}
            </div>
          </section>
          <section>
            <small>
              {t("Last close", "آخرین قیمت بسته شدن")} {fmt(m.close)} ·{" "}
              {live && f
                ? t("Last bar still forming", "کندل آخر هنوز بسته نشده")
                : t("Closed candles only", "فقط کندل‌های بسته‌شده")}
            </small>
            <label className="inline">
              <input
                type="checkbox"
                checked={live}
                onChange={() => toggle(!live)}
              />
              {t("Live candle", "کندل زنده")}
            </label>
          </section>
          <Chart
            key={frame}
            bars={live && f ? [...bars, f] : bars}
            level={r.level}
          />
          <footer>
            {(["rsi", "macd", "atr", "vwap"] as const).map((key) => {
              const [, name, tip] = columns.find((x) => x[0] === key)!;
              return (
                <span key={key} title={tip}>
                  {name} <b>{m[key] == null ? "—" : fmt(m[key])}</b>
                </span>
              );
            })}
          </footer>
        </article>
        <article>
          <section>
            <b>{t("Setup monitor", "پایش الگو")}</b>
            <div>
              {directions.map((x) => (
                <button
                  key={x}
                  className={side === x ? "selected" : ""}
                  onClick={() => choose(x)}
                >
                  {sideText(x)}
                </button>
              ))}
            </div>
          </section>
          <Setup d={d} side={side} />
        </article>
      </div>
      {technical ? (
        <Technical d={d} select={select} />
      ) : (
        d.settings.position && (
          <div className="cards">
            <PositionPanel d={d} p={d.settings.position} />
          </div>
        )
      )}
      <div className="grid">
        <article>
          <h3>{t("Where price has turned", "نقاط چرخش قیمت")}</h3>
          <p>
            {t(
              "Buyers previously stepped in near support. Sellers stepped in near resistance. These hourly turning points can break. They don’t change your strategy automatically.",
              "در گذشته خریداران نزدیک حمایت و فروشندگان نزدیک مقاومت وارد شده‌اند. این سطوح یک‌ساعته ممکن است شکسته شوند و استراتژی شما را خودکار تغییر نمی‌دهند.",
            )}
          </p>
          {(["below", "above"] as const).map((key) => (
            <div key={key}>
              <b>
                {key === "below"
                  ? t("Support below", "حمایت‌های پایین‌تر")
                  : t("Resistance above", "مقاومت‌های بالاتر")}
              </b>
              <section className="zones">
                {d.zones[key].length ? (
                  d.zones[key].map((z) => (
                    <span key={z.value}>
                      {fmt(z.value)}{" "}
                      <small>
                        {z.hits}{" "}
                        {fa ? "نقطهٔ چرخش" : z.hits === 1 ? "pivot" : "pivots"}
                      </small>
                    </span>
                  ))
                ) : (
                  <p>{t("No recent turns found", "نقطهٔ چرخش اخیر پیدا نشد")}</p>
                )}
              </section>
            </div>
          ))}
          <details>
            <summary>
              {t("How to read the indicators", "راهنمای اندیکاتورها")}
            </summary>
            {columns.map(([k, label, tip]) => (
              <p key={k}>
                <b>{label}</b> · {tip}
              </p>
            ))}
          </details>
        </article>
        {technical ? (
          <article>
            <h3>{t("Strategy reference", "مرور استراتژی")}</h3>
            {directions.map((x) => (
              <p key={x}>
                <b>
                  {sideText(x)} · {stageText(d.states[x].stage)}
                </b>
                <br />
                {description(x, d.states[x].stage, d.settings, lang)}
              </p>
            ))}
            <p>
              {t(
                "Personal position and alert history are hidden on this tab. The configured levels are visible.",
                "اطلاعات موقعیت و تاریخچهٔ هشدارها در این صفحه پنهان است. سطوح تنظیم‌شده دیده می‌شوند.",
              )}
            </p>
          </article>
        ) : (
          <Alerts d={d} />
        )}
      </div>
    </>
  );
}
const pages = ["Overview", "Technical", "Backtest", "Settings"] as const;
function App({
  profile,
  controls,
  language,
  update,
}: {
  profile: Profile;
  controls: ReactNode;
  language: ReactNode;
  update: (p: Profile) => void;
}) {
  const { fa, t } = useCopy();
  const preference = "alerts." + profile.id;
  const [page, go] = useState<(typeof pages)[number]>("Overview"),
    [d, set] = useState<Dashboard>(),
    [online, connect] = useState(false),
    [now, clock] = useState(Date.now() / 1000),
    [alerts, enable] = useState(
      localStorage[preference] === "on" &&
        window.Notification?.permission === "granted",
    );
  useEffect(() => {
    const socket = io({ auth: { uid: profile.id } });
    const expire = () => window.dispatchEvent(new Event("expired"));
    socket
      .on("connect", () => connect(true))
      .on("disconnect", (reason) => {
        connect(false);
        if (reason === "io server disconnect") expire();
      })
      .on("connect_error", (e) => {
        if (e.message === "expired") expire();
      })
      .on("snapshot", (v: Dashboard) => {
        if (v.profile.id !== profile.id) return expire();
        set(v);
        update(v.profile);
      })
      .on("alert", (n: Notice) => {
        if (
          localStorage[preference] === "on" &&
          window.Notification?.permission === "granted"
        )
          new Notification("ETH/USDT · " + n.title, {
            body: fmt(n.price) + " USDT · " + n.body,
            tag: preference + n.title + n.time,
          });
      });
    const timer = setInterval(() => clock(Date.now() / 1000), 5000);
    return () => {
      socket.disconnect();
      clearInterval(timer);
    };
  }, [profile.id]);
  async function toggle() {
    if (
      !alerts &&
      (!window.Notification ||
        (await Notification.requestPermission()) !== "granted")
    )
      return alert(
        t(
          "Allow browser notifications first.",
          "ابتدا اجازهٔ نمایش اعلان را در مرورگر بدهید.",
        ),
      );
    localStorage[preference] = alerts ? "off" : "on";
    enable(!alerts);
  }
  const live = online && d?.status === "Live" && now - d.asOf < 45;
  return (
    <>
      <header>
        <nav>
          <Radar size={26} />
          Trade Sentinel
          <span className="spacer" />
          <small className={live ? "ok" : "bad"}>
            ●{" "}
            {live
              ? t("Live", "زنده")
              : d?.status === "Connecting"
                ? t("Connecting", "در حال اتصال")
                : t("Paused", "متوقف")}
          </small>
          <button onClick={toggle}>
            {alerts ? <BellRing size={16} /> : <Bell size={16} />}{" "}
            {alerts
              ? t("Browser on", "اعلان فعال")
              : t("Browser off", "اعلان غیرفعال")}
          </button>
          {controls}
        </nav>
      </header>
      <main>
        <div className="tabs">
          {pages.map((x, i) => {
            const Icon = [Activity, ChartCandlestick, HistoryIcon, Settings][i];
            return (
              <button
                key={x}
                className={x === page ? "selected" : ""}
                onClick={() => go(x)}
              >
                <Icon size={16} />
                {fa ? ["نمای کلی", "تحلیل تکنیکال", "بک‌تست", "تنظیمات"][i] : x}
              </button>
            );
          })}
        </div>
        {!live && (
          <p className="bad">
            {d?.bars
              ? t(
                  "Showing last known values.",
                  "آخرین داده‌های در دسترس نمایش داده می‌شوند.",
                )
              : t(
                  "Waiting for current market data.",
                  "در انتظار داده‌های جدید بازار.",
                )}{" "}
            {t("Retrying automatically.", "تلاش مجدد خودکار است.")}{" "}
            {d?.reason?.match(/HTTP [0-9]+/)?.[0]}
          </p>
        )}
        {page === "Settings" && (
          <article className="account">
            {language}
            {d && <Telegram d={d} />}
          </article>
        )}
        {d &&
          (page === "Settings" ? (
            <SettingsPanel
              s={d.settings ?? defaults(0)}
              done={() => go("Overview")}
            />
          ) : page === "Backtest" ? (
            <Backtest />
          ) : d.settings && d.bars && d.asOf > 0 ? (
            <Market
              d={d}
              technical={page === "Technical"}
              configure={() => go("Settings")}
            />
          ) : (
            <p>
              {t("Loading closed candles…", "در حال دریافت کندل‌های بسته‌شده…")}
            </p>
          ))}
        <p>
          {t(
            "Read-only · Estimates in USDT · Tehran time",
            "فقط برای پایش · برآوردها به تتر · ساعت تهران",
          )}{" "}
          ·{" "}
          <a href="https://www.tradingview.com/">
            TradingView Lightweight Charts™ © 2026 TradingView, Inc.
          </a>
        </p>
      </main>
    </>
  );
}
createRoot(document.querySelector("#root")!).render(
  <Account>
    {(profile, controls, language, update) => (
      <App key={profile.id} {...{ profile, controls, language, update }} />
    )}
  </Account>,
);
