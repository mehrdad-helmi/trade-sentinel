import { Lens, Journal, Scanner, ClockPicker } from "./lens";
import { weeks, type Horizon } from "../src/lens";
import { strategy } from "../src/model";
import { Release } from "./help";
import { Skeleton } from "./Skeleton";
import { mixed } from "./bidi";
import { Board, Favorite, Inbox, Preferences, usePortfolio } from "./portfolio";
import { effective, turnover } from "../src/model";
import {
  LayoutDashboard,
  ChartNoAxesCombined,
  SlidersHorizontal,
} from "lucide-react";
import { MarketPicker, MarketRoute } from "./markets";
import { pair } from "../src/pairs";
import { Install } from "./install";
import { Help, Welcome } from "./help";
import { Account, Telegram, useCopy, post } from "./account";
import { description, summary } from "../src/locale";
import type { Profile } from "../src/accounts";
import type { ReactNode } from "react";
import { defaults } from "../src/model";
import { risk } from "../src/alerts";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Radar,
  BookOpen,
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
import { lazy, Suspense } from "react";
import "./style.css";

if ("serviceWorker" in navigator && window.isSecureContext) {
  void navigator.serviceWorker
    .register("/sw.js", { updateViaCache: "none" })
    .catch(() => console.warn("Service worker unavailable"));
}
async function notify(title: string, options: NotificationOptions) {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.active)
      return await registration.showNotification(title, options);
    new Notification(title, options);
  } catch {
    console.warn("Notification unavailable");
  }
}
const Chart = lazy(() => import("./chart"));
function useColumns() {
  const { t } = useCopy();
  const columns: [keyof Metrics, string, string][] = [
    ["close", t("app.close"), t("app.lastFinishedCandlePriceACandle")],
    ["rsi", "RSI 14", t("app.strengthOfRecentMovesFrom0")],
    ["macd", "MACD", t("app.fastMinusSlowMovingAveragePositive")],
    ["signal", t("app.signal"), t("app.smoothedMACDUsedAsItsComparison")],
    ["hist", "MACD Δ", t("app.macdMinusItsSignalLinePositive")],
    ...([20, 50, 200] as const).map(
      (n) =>
        ["ema" + n, "EMA " + n, t("app.emaHint", { n })] as [
          keyof Metrics,
          string,
          string,
        ],
    ),
    ["atr", "ATR 14", t("app.atrHint")],
    ["vwap", "VWAP", t("app.averagePriceWeightedByVolumeSince")],
    ["relative", t("app.volume"), t("app.volumeDividedByThePrevious20")],
    ["body", t("app.bodyRatio"), t("app.howMuchOfTheHighTo")],
    [
      "lower",
      t("app.bbLow"),
      t("app.lowerVolatilityBandTwoStandardDeviations"),
    ],
    [
      "upper",
      t("app.bbHigh"),
      t("app.upperVolatilityBandTwoStandardDeviations"),
    ],
    ["fib50", t("app.fib50"), t("app.midpointOfTheLast50Bars")],
    ["fib618", t("app.fib618"), t("app.price618DownFromThe")],
    [
      "divergence",
      t("app.bearishDivergence"),
      t("app.priceMadeAHigherPeakWhile"),
    ],
    ["bullish", t("app.bullishDivergence"), t("app.priceMadeALowerLowWhile")],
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
        <h3>{t("app.timeframeOverview")}</h3>
        <p>{t("app.closedBarsOnlyScrollHorizontallyFor")}</p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>{t("app.interval")}</th>
                {columns.map(([key, name, tip]) => (
                  <th key={key} title={tip}>
                    <bdi>{name}</bdi>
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
                        dir={typeof v === "number" ? "ltr" : undefined}
                        className={
                          key === "hist" ? (m.hist > 0 ? "ok" : "bad") : ""
                        }
                      >
                        {typeof v === "boolean"
                          ? v
                            ? t("app.yes")
                            : t("app.no")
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
  const s = effective(d.settings, d.states[side], d.bars["1h"]),
    r = levels(s, side),
    state = d.states[side],
    h = d.metrics["1h"],
    q = d.metrics["15m"],
    last = d.bars["1h"].at(-1)!,
    up = side === "Long",
    k = sign(side),
    bull = h.close > last.open;
  const checks: [ReactNode, ReactNode, boolean][] = [
    [
      t("setup.closeTrigger"),
      fmt(h.close) + " / " + fmt(r.trigger),
      k * (h.close - r.trigger) > 0,
    ],
    [
      t("app.volume1h"),
      fmt(h.relative) + "× / " + s.volume + "×",
      h.relative >= s.volume,
    ],
    [
      t("app.body1h"),
      <>
        {bull ? t("app.up") : t("app.down")}
        <bdi dir="ltr">
          {Math.round(100 * h.body)}% / {s.body}%
        </bdi>
      </>,
      h.body >= s.body / 100 && k * (h.close - last.open) > 0,
    ],
    [
      "RSI · 15m",
      fmt(q.rsi) + " / " + (up ? "50–70" : "30–50"),
      up ? q.rsi >= 50 && q.rsi <= 70 : q.rsi >= 30 && q.rsi <= 50,
    ],
    ["MACD Δ · 15m", fmt(q.hist), k * q.hist > 0],
    [
      <>
        {up ? t("app.above") : t("app.below")} <bdi dir="ltr">EMA 20 · 15m</bdi>
      </>,
      fmt(q.ema20),
      k * (q.close - q.ema20) > 0,
    ],
    [
      up ? t("app.bearishDivergence") : t("app.bullishDivergence"),
      (up ? q.divergence : q.bullish) ? t("app.detected") : t("app.none"),
      !(up ? q.divergence : q.bullish),
    ],
  ];
  if (s.alignment)
    checks.push([
      t("alignment"),
      fmt(h.ema20) + " / " + fmt(h.ema50),
      k * (h.ema20 - h.ema50) > 0,
    ]);
  if (s.liquidity) {
    const value = turnover(d.bars["1h"]);
    checks.push([
      t("liquidity"),
      fmt(value) + " / " + fmt(s.liquidity),
      value >= s.liquidity,
    ]);
  }
  return (
    <>
      <div className="stage">
        <label>
          {sideText(side)} · {up ? t("app.priceRISE") : t("app.priceFALL")}
        </label>
        <h2>{stageText(state.stage)}</h2>
        <div className="setup-reference">
          <span>
            {t("mode")} · <b>{t(s.mode ?? "Manual")}</b>
          </span>
          <span>
            {t(up ? "setup.resistance" : "setup.support")} ·{" "}
            <bdi dir="ltr">
              {fmt(r.level)} {pair(d.symbol).quote}
            </bdi>
          </span>
        </div>
        <div className="setup-event">
          {mixed(description(side, state, s, lang, d.symbol))}
        </div>
        {state.stage === "Invalidated" && (
          <>
            {state.invalidation?.level !== undefined &&
              state.invalidation.level !== r.level && (
                <div>
                  {t("setup.previous")} ·{" "}
                  <bdi dir="ltr">{fmt(state.invalidation.level)}</bdi>
                </div>
              )}
            <div className="setup-rearm">
              {t("setup.rearm", {
                dir: t(up ? "above" : "below"),
                trigger: fmt(r.trigger),
              })}
            </div>
          </>
        )}
        {state.started && (
          <div>
            {t("app.expires")}
            {stamp(state.started + s.hours * 3600)}
          </div>
        )}
      </div>
      <label>{t("app.latestCLOSEDBARS")}</label>
      <small className="latest-hour">
        {t("setup.latest")} · {stamp(last.time + 3600)} · {t("app.tehran")}
      </small>
      {checks.map(([name, value, ok], index) => (
        <section className="row" key={index}>
          {ok ? (
            <Check size={16} className="ok" />
          ) : (
            <ChevronRight size={16} color="#aeb6c5" />
          )}
          <span className="check-label">
            <bdi>{name}</bdi>
          </span>
          <small className="check-value">
            {typeof value === "string" ? (
              <bdi dir={/[0-9]/.test(value) ? "ltr" : "auto"}>{value}</bdi>
            ) : (
              value
            )}
          </small>
        </section>
      ))}
      {(state.stage === "Breakout" || state.stage === "Retest") && (
        <p>
          {t("app.revisit")}{" "}
          <bdi dir="ltr">
            {fmt(r.low)}–{fmt(r.high)}
          </bdi>{" "}
          · {t("app.cancelOnHourlyClose")} {up ? t("below") : t("above")}{" "}
          {fmt(r.stop)}. {t("app.checksShowCurrentValuesConfirmationAlso")}
        </p>
      )}
    </>
  );
}
function Alerts({ d }: { d: Dashboard }) {
  const { t, stamp, errorText } = useCopy();
  const [message, set] = useState(""),
    [busy, wait] = useState(false);
  return (
    <article>
      <section>
        <b>{t("app.signalHistory")}</b>
        <small>
          {t("app.telegram")} · {t(`delivery.${d.delivery}`)}
        </small>
      </section>
      <div className="history">
        {!d.history.length && <p>{t("app.noChangesYetPriceAlertsWork")}</p>}
        {d.history.map((n, i) => (
          <details key={i}>
            <summary>
              {mixed(n.title)} · <bdi dir="ltr">{fmt(n.price)}</bdi>
              <small>{stamp(n.time)}</small>
            </summary>
            <p>{mixed(n.body)}</p>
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
            set(t("app.telegramAcceptedTheTestMessage"));
          } catch (e) {
            set(errorText((e as Error).message));
          } finally {
            wait(false);
          }
        }}
      >
        {busy ? t("app.sending") : t("app.testTelegram")}
      </button>
      <p role="status">
        {d.telegram ? message : t("app.connectTelegramInSettings")}
      </p>
    </article>
  );
}
function Market({
  d,
  technical,
  live: connected,
  configure,
}: {
  d: Dashboard;
  technical: boolean;
  live: boolean;
  configure: () => void;
}) {
  const columns = useColumns(),
    { t, lang, stamp, sideText, stageText } = useCopy();
  const [frame, select] = useState<Horizon>("1h"),
    [side, choose] = useState<Side>("Long"),
    [live, toggle] = useState(true);
  const weekly = frame === "1w",
    f = weekly ? undefined : d.forming[frame],
    bars = weekly ? weeks(d.bars["1d"]) : d.bars[frame],
    m = weekly
      ? {
          close: bars.at(-1)?.close ?? NaN,
          rsi: d.studies?.["1w"]?.stats.RSI,
          macd: d.studies?.["1w"]?.stats.MACD,
          atr: d.studies?.["1w"]?.stats.ATR,
          vwap: d.studies?.["1w"]?.stats.VWAP,
        }
      : d.metrics[frame],
    r = levels(effective(d.settings, d.states[side], d.bars["1h"]), side);
  const delta = 100 * (d.price / r.level - 1);
  return (
    <>
      <section className="title">
        <div>
          <label>{t("app.exchange")}</label>
          <h1 dir="ltr">
            {pair(d.symbol).base} <span>/ {pair(d.symbol).quote}</span> &nbsp;{" "}
            {fmt(d.price)}
          </h1>
          <small>
            <bdi dir="ltr">{fmt(delta)}%</bdi> {t("app.from")}{" "}
            {side === "Long" ? t("app.resistance") : t("app.support")}{" "}
            {t("app.at")} {fmt(r.level)}
          </small>
        </div>
        <small>
          {stamp(d.asOf)} · {t("app.tehran")}
        </small>
      </section>
      <Lens
        live={connected}
        d={d}
        technical={technical}
        frame={frame}
        set={select}
      />
      {!technical && (
        <article className="brief">
          <b>{t("app.whatSHappening")}</b>
          <p>{mixed(summary(d.metrics, lang))}</p>
          {directions.map((dir) => (
            <p key={dir}>
              <strong>
                {sideText(dir)} · {stageText(d.states[dir].stage)}
              </strong>{" "}
              &nbsp;{" "}
              {mixed(
                description(
                  dir,
                  d.states[dir],
                  effective(d.settings, d.states[dir], d.bars["1h"]),
                  lang,
                  d.symbol,
                ),
              )}
            </p>
          ))}
          {d.settings.position ? (
            <b>{mixed(risk(d.settings, d.price, lang, d.symbol))}</b>
          ) : (
            <button className="primary" onClick={configure}>
              {t("app.addMyPosition")}
            </button>
          )}
        </article>
      )}
      <div className="grid">
        <article>
          <section>
            <b>{t("app.priceVolume")}</b>
            <ClockPicker frame={frame} set={select} />
          </section>
          {bars.length ? (
            <>
              <section>
                <small>
                  {t("app.lastClose")} {fmt(m.close)} ·{" "}
                  {live && f
                    ? t("app.lastBarStillForming")
                    : t("app.closedCandlesOnly")}
                </small>
                {!weekly && (
                  <label className="inline">
                    <input
                      type="checkbox"
                      checked={live}
                      onChange={() => toggle(!live)}
                    />
                    {t("app.liveCandle")}
                  </label>
                )}
              </section>
              <Suspense
                fallback={
                  <Skeleton
                    label={t("app.loadingClosedCandles")}
                    kind="chart"
                  />
                }
              >
                <Chart
                  data={d}
                  frame={frame}
                  technical={technical}
                  base={pair(d.symbol).base}
                  key={frame}
                  bars={live && f ? [...bars, f] : bars}
                  level={r.level}
                />
              </Suspense>
            </>
          ) : (
            <p>{t("lens.missing")}</p>
          )}
          <div className="indicators">
            {(["rsi", "macd", "atr", "vwap"] as const).map((key) => {
              const [, name, tip] = columns.find((x) => x[0] === key)!;
              return (
                <span key={key} title={tip}>
                  <bdi dir="ltr">{name}</bdi>
                  <b dir="ltr">{m[key] == null ? "—" : fmt(m[key])}</b>
                </span>
              );
            })}
          </div>
        </article>
        <article>
          <section>
            <b>{t("app.setupMonitor")}</b>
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
          <h3>{t("app.wherePriceHasTurned")}</h3>
          <p>{t("app.buyersPreviouslySteppedInNearSupport")}</p>
          {(["below", "above"] as const).map((key) => (
            <div key={key}>
              <b>
                {key === "below"
                  ? t("app.supportBelow")
                  : t("app.resistanceAbove")}
              </b>
              <section className="zones">
                {d.zones[key].length ? (
                  d.zones[key].map((z) => (
                    <span key={z.value}>
                      {fmt(z.value)}{" "}
                      <small>
                        {z.hits} {t(z.hits === 1 ? "app.pivot" : "app.pivots")}
                      </small>
                    </span>
                  ))
                ) : (
                  <p>{t("app.noRecentTurnsFound")}</p>
                )}
              </section>
            </div>
          ))}
          <details>
            <summary>{t("app.howToReadTheIndicators")}</summary>
            {columns.map(([k, label, tip]) => (
              <p key={k}>
                <b>{label}</b> · {tip}
              </p>
            ))}
          </details>
        </article>
        {technical ? (
          <article>
            <h3>{t("app.strategyReference")}</h3>
            {directions.map((x) => (
              <p key={x}>
                <b>
                  {sideText(x)} · {stageText(d.states[x].stage)}
                </b>
                <br />
                {mixed(
                  description(
                    x,
                    d.states[x],
                    effective(d.settings, d.states[x], d.bars["1h"]),
                    lang,
                    d.symbol,
                  ),
                )}
              </p>
            ))}
            <p>{t("app.personalPositionAndAlertHistoryAre")}</p>
          </article>
        ) : (
          <Alerts d={d} />
        )}
      </div>
    </>
  );
}
const pages = [
  "Overview",
  "Technical",
  "Backtest",
  "Alerts",
  "Strategy",
] as const;
const globalPages = [
  "Dashboard",
  "Overview",
  "Notifications",
  "Settings",
  "Help",
] as const;
type Page = (typeof pages)[number] | (typeof globalPages)[number];
function routePage(): Page {
  const parts = location.pathname.split("/");
  return (
    (parts[1] === "market"
      ? pages.find((p) => p.toLowerCase() === parts[3])
      : globalPages.find((p) => p.toLowerCase() === parts[1])) ?? "Overview"
  );
}
function App({
  profile,
  symbol,
  selectMarket,
  controls,
  language,
  update,
}: {
  profile: Profile;
  symbol: string;
  selectMarket: (s: string) => void;
  controls: ReactNode;
  language: ReactNode;
  update: (p: Profile) => void;
}) {
  const { t } = useCopy();
  const [waiting, setWaiting] = useState(false);
  const [markets, setMarkets] = useState<string[]>();
  const [unavailable, fail] = useState(false);
  const preference = "alerts." + profile.id;
  const { data, change, failed, refresh } = usePortfolio(profile.id);
  const [page, setPage] = useState<Page>(routePage);
  const marketPage = pages.some((p) => p === page);
  function go(next: Page) {
    const path = pages.some((p) => p === next)
      ? "/market/" +
        symbol +
        (next === "Overview" ? "" : "/" + next.toLowerCase())
      : "/" + next.toLowerCase();
    if (location.pathname !== path) window.history.pushState(null, "", path);
    if (next === "Dashboard" || next === "Notifications" || next === "Alerts")
      void refresh();
    setPage(next);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    const pop = () => setPage(routePage());
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const [d, set] = useState<Dashboard>(),
    [online, connect] = useState(false),
    [now, clock] = useState(Date.now() / 1000),
    [alerts, enable] = useState(
      localStorage[preference] === "on" &&
        window.Notification?.permission === "granted",
    );
  useEffect(() => {
    const delay = window.setTimeout(() => setWaiting(true), 5000);
    const socket = io({ auth: { uid: profile.id, symbol } });
    const controller = new AbortController();
    function refresh() {
      fetch("/api/markets", { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((v) => {
          setMarkets((previous) => v?.symbols ?? previous ?? []);
        })
        .catch(() => setMarkets((previous) => previous ?? []));
    }
    refresh();
    socket.on("markets", setMarkets).on("unavailable", () => {
      fail(true);
      set(undefined);
    });
    const expire = () => window.dispatchEvent(new Event("expired"));
    socket
      .on("connect", () => {
        connect(true);
        fail(false);
      })
      .on("disconnect", (reason) => {
        connect(false);
        if (reason === "io server disconnect") expire();
      })
      .on("connect_error", (e) => {
        if (e.message === "expired") expire();
        if (e.message === "market") fail(true);
      })
      .on("snapshot", (v: Dashboard) => {
        if (v.profile.id !== profile.id) return expire();
        if (v.symbol !== symbol) return;
        fail(false);
        set(v);
        update(v.profile);
      })
      .on("alert", (n: Notice & { symbol: string }) => {
        void refresh();
        if (
          localStorage[preference] === "on" &&
          window.Notification?.permission === "granted"
        )
          void notify(
            mixed((n.symbol ? pair(n.symbol).label + " · " : "") + n.title),
            {
              data: n.symbol ? "/market/" + n.symbol : "/dashboard",
              icon: "/icon-192.png",
              body: mixed(
                (n.symbol
                  ? fmt(n.price) + " " + pair(n.symbol).quote + " · "
                  : "") + n.body,
              ),
              tag: preference + n.symbol + n.title + n.time,
            },
          );
      });
    const timer = setInterval(() => clock(Date.now() / 1000), 5000);
    return () => {
      window.clearTimeout(delay);
      controller.abort();
      socket.removeAllListeners();
      socket.disconnect();
      clearInterval(timer);
    };
  }, [profile.id, symbol]);
  async function toggle() {
    if (
      !alerts &&
      (!window.Notification ||
        (await Notification.requestPermission()) !== "granted")
    )
      return alert(t("app.allowBrowserNotificationsFirst"));
    localStorage[preference] = alerts ? "off" : "on";
    enable(!alerts);
  }
  const connecting = (!d && !unavailable) || d?.status === "Connecting";
  const live = online && d?.status === "Live" && now - d.asOf < 45;
  return (
    <>
      {d?.release && <Release />}
      {!d?.release && d?.showHelp && <Welcome open={() => go("Help")} />}
      <header>
        <nav>
          <div className="identity">
            <span className="brand" dir="ltr">
              <Radar size={23} />
              Chita Trade
            </span>
            <small
              className={
                "connection " + (live ? "ok" : connecting ? "pending" : "bad")
              }
            >
              ●{" "}
              {live
                ? t("app.live")
                : connecting
                  ? t("app.connecting")
                  : t("app.paused")}
            </small>
          </div>
          <MarketPicker
            uid={profile.id}
            symbol={symbol}
            markets={markets}
            favorites={
              data?.rows.filter((r) => r.star).map((r) => r.symbol) ?? []
            }
            positions={
              data?.rows.filter((r) => r.position).map((r) => r.symbol) ?? []
            }
            select={selectMarket}
          />
          {data && (
            <Favorite
              symbol={symbol}
              on={!!data.rows.find((r) => r.symbol === symbol)?.star}
              change={change}
            />
          )}
          <button
            className="alert-toggle"
            onClick={toggle}
            aria-pressed={alerts}
            aria-label={t(alerts ? "app.browserOn" : "app.browserOff")}
          >
            {alerts ? <BellRing size={18} /> : <Bell size={18} />}
            <span>{alerts ? t("app.browserOn") : t("app.browserOff")}</span>
          </button>
          {controls}
        </nav>
      </header>
      <main className="workspace">
        <div className="global-nav">
          {globalPages.map((x, i) => {
            const Icon = [
              LayoutDashboard,
              ChartNoAxesCombined,
              Bell,
              Settings,
              BookOpen,
            ][i];
            const selected = page === x || (marketPage && x === "Overview");
            const count = data?.messages.filter((m) => !m.read).length;
            return (
              <button
                key={x}
                className={selected ? "selected" : ""}
                aria-current={selected ? "page" : undefined}
                onClick={() => go(x)}
              >
                <Icon size={17} />
                {t(x === "Overview" ? "market" : `page.${x}`)}
                {x === "Notifications" && !!count && <sup>{count}</sup>}
              </button>
            );
          })}
        </div>
        {failed && (
          <p role="alert" className="bad">
            {t("account.requestFailedPleaseRetry")}
          </p>
        )}
        {marketPage && (
          <div className="tabs">
            {pages.map((x, i) => {
              const Icon = [
                Activity,
                ChartCandlestick,
                HistoryIcon,
                Bell,
                SlidersHorizontal,
              ][i];
              return (
                <button
                  key={x}
                  aria-current={x === page ? "page" : undefined}
                  className={x === page ? "selected" : ""}
                  onClick={() => go(x)}
                >
                  <Icon size={16} />
                  {t(`page.${x}`)}
                </button>
              );
            })}
          </div>
        )}
        {marketPage && unavailable && (
          <p role="alert" className="bad">
            {t("market.unavailable")}{" "}
            <button onClick={() => location.reload()}>
              {t("offline.retry")}
            </button>
          </p>
        )}
        {pair(symbol).quote === "IRT" && marketPage && (
          <p>{t("market.unit")}</p>
        )}
        {!unavailable && !live && marketPage && (d || waiting) && (
          <p className="bad">
            {d?.bars
              ? t("app.showingLastKnownValues")
              : t("app.waitingForCurrentMarketData")}{" "}
            {t("app.retryingAutomatically")}{" "}
            {d?.reason?.match(/HTTP [0-9]+/)?.[0]}
          </p>
        )}
        <Install
          offer={!d?.release && d?.showHelp === false && page === "Overview"}
          settings={page === "Settings"}
        />
        {marketPage && page !== "Alerts" && !unavailable && !d && (
          <Skeleton kind="page" label={t("app.loading")} />
        )}
        {page === "Settings" && (
          <article className="account">
            {language}
            {d ? (
              <Telegram d={d} />
            ) : (
              !unavailable && <Skeleton label={t("app.loading")} />
            )}
          </article>
        )}
        {!data &&
          !failed &&
          ["Dashboard", "Settings", "Notifications", "Alerts"].includes(
            page,
          ) && <Skeleton kind="page" label={t("app.loading")} />}
        {page === "Settings" && data && (
          <Preferences data={data} change={change} />
        )}
        {page === "Dashboard" && data && (
          <>
            <Board
              data={data}
              select={selectMarket}
              change={change}
              inbox={() => go("Notifications")}
            />
            <Scanner select={selectMarket} />
          </>
        )}
        {(page === "Notifications" || page === "Alerts") && data && (
          <Inbox
            key={page}
            current={page === "Alerts" ? symbol : undefined}
            data={data}
            select={selectMarket}
            change={change}
          />
        )}
        {page === "Alerts" && (
          <button className="primary" onClick={() => go("Strategy")}>
            {t("tools.alertsReports")}
          </button>
        )}
        {page === "Help" ? (
          <Help />
        ) : (
          marketPage &&
          page !== "Alerts" &&
          !unavailable &&
          d &&
          (page === "Strategy" && d.settings ? (
            <SettingsPanel
              auto={
                d.bars
                  ? (() => {
                      const a = strategy(
                        { ...d.settings, mode: "Adaptive" },
                        d.bars["1h"].slice(0, -1),
                      );
                      return fmt(a.level) + " / " + fmt(a.support);
                    })()
                  : undefined
              }
              symbol={symbol}
              s={d.settings ?? defaults(0)}
              done={() => {
                void refresh();
                go("Overview");
              }}
            />
          ) : page === "Backtest" ? (
            <>
              <Backtest symbol={symbol} settings={d.settings} />
              <Journal symbol={symbol} />
            </>
          ) : d.settings && d.bars && d.asOf > 0 ? (
            <Market
              d={d}
              live={!!live}
              technical={page === "Technical"}
              configure={() => go("Strategy")}
            />
          ) : (
            <>
              <p>{t("market.warm")}</p>
              <Skeleton kind="page" label={t("app.loading")} />
            </>
          ))
        )}
        <footer className="site-footer">
          <span>
            <Radar size={16} />
            {t("app.disclaimer")}
          </span>
          <a dir="ltr" href="https://www.tradingview.com/">
            TradingView Lightweight Charts™ © 2026 TradingView, Inc.
          </a>
        </footer>
      </main>
    </>
  );
}
createRoot(document.querySelector("#root")!).render(
  <Account offlineGuide={<Help />}>
    {(profile, controls, language, update) => (
      <MarketRoute key={profile.id}>
        {(symbol, selectMarket) => (
          <App
            key={symbol}
            {...{ symbol, selectMarket, profile, controls, language, update }}
          />
        )}
      </MarketRoute>
    )}
  </Account>,
);
