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
  reading,
  explain,
  sign,
} from "../src/model";
import type { Frame, Metrics } from "../src/engine";
import {
  SettingsPanel,
  PositionPanel,
  Backtest,
  fmt,
  stamp,
  post,
} from "./tools";
import { Chart } from "./chart";
import "./style.css";

const columns: [keyof Metrics, string, string][] = [
  [
    "close",
    "Close",
    "Last finished candle price. A candle summarizes one time interval.",
  ],
  [
    "rsi",
    "RSI 14",
    "Strength of recent moves from 0 to 100. Above 70 or below 30 can mean a stretched move, without guaranteeing a reversal.",
  ],
  [
    "macd",
    "MACD",
    "Fast minus slow moving average. Positive values put the fast average above the slow one.",
  ],
  ["signal", "Signal", "Smoothed MACD used as its comparison line."],
  [
    "hist",
    "MACD Δ",
    "MACD minus its signal line. Positive values favor upward momentum, negative values favor downward momentum.",
  ],
  ...([20, 50, 200] as const).map(
    (n) =>
      [
        "ema" + n,
        "EMA " + n,
        "Average over " +
          n +
          " bars that gives more weight to recent prices. Trading above it favors buyers.",
      ] as [keyof Metrics, string, string],
  ),
  [
    "atr",
    "ATR 14",
    "Average recent range in USDT. Larger swings increase the risk of hitting a liquidation level in either direction.",
  ],
  [
    "vwap",
    "VWAP",
    "Average price weighted by volume since Tehran midnight. Shown through 1h only.",
  ],
  [
    "relative",
    "Volume ×",
    "Volume divided by the previous 20 bars’ average. 1.5 means 50% higher activity.",
  ],
  [
    "body",
    "Body ratio",
    "How much of the high-to-low range was covered between open and close. Direction matters too.",
  ],
  [
    "lower",
    "BB low",
    "Lower volatility band, two standard deviations below the 20-bar average.",
  ],
  [
    "upper",
    "BB high",
    "Upper volatility band, two standard deviations above the 20-bar average. A touch alone does not confirm a turn.",
  ],
  [
    "fib50",
    "Fib 50%",
    "Midpoint of the last 50 bars’ range. A reference price only.",
  ],
  [
    "fib618",
    "Fib 61.8%",
    "Price 61.8% down from the 50-bar high toward the low. A possible reaction area.",
  ],
  [
    "divergence",
    "Bearish divergence",
    "Price made a higher peak while RSI made a lower peak. Buyers may be weakening.",
  ],
  [
    "bullish",
    "Bullish divergence",
    "Price made a lower low while RSI made a higher low. Sellers may be weakening.",
  ],
];
function Technical({
  d,
  select,
}: {
  d: Dashboard;
  select: (f: Frame) => void;
}) {
  return (
    <>
      <article>
        <h3>Timeframe overview</h3>
        <p>
          Closed bars only · Scroll horizontally for all values. Select an
          interval to update the chart.
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Interval</th>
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
                            ? "Yes"
                            : "No"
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
      "Hourly close",
      fmt(h.close) + (up ? " > " : " < ") + fmt(r.trigger),
      k * (h.close - r.trigger) > 0,
    ],
    [
      "Volume · 1h",
      fmt(h.relative) + "× / " + s.volume + "×",
      h.relative >= s.volume,
    ],
    [
      "Body · 1h",
      (bull ? "Up " : "Down ") +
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
      (up ? "Above" : "Below") + " EMA 20 · 15m",
      fmt(q.ema20),
      k * (q.close - q.ema20) > 0,
    ],
    [
      (up ? "Bearish" : "Bullish") + " divergence",
      (up ? q.divergence : q.bullish) ? "Detected" : "None",
      !(up ? q.divergence : q.bullish),
    ],
  ];
  return (
    <>
      <div className="stage">
        <label>
          {side.toUpperCase()} · {up ? "PRICE RISE" : "PRICE FALL"}
        </label>
        <h2>{state.stage}</h2>
        {explain(side, state.stage, s)}
        {state.started && (
          <div>Expires {stamp(state.started + s.hours * 3600)}</div>
        )}
      </div>
      <label>LATEST CLOSED BARS</label>
      {checks.map(([name, value, ok]) => (
        <section className="row" key={name}>
          {ok ? (
            <Check size={16} className="ok" />
          ) : (
            <ChevronRight size={16} color="#aeb6c5" />
          )}
          {name}
          <span className="spacer" />
          <small>{value}</small>
        </section>
      ))}
      <p>
        Revisit {fmt(r.low)}–{fmt(r.high)} · Cancel on hourly close{" "}
        {up ? "below" : "above"} {fmt(r.stop)}. Checks show current values.
        Confirmation also requires the steps in order.
      </p>
    </>
  );
}
function Alerts({ d }: { d: Dashboard }) {
  const [message, set] = useState(""),
    [busy, wait] = useState(false);
  return (
    <article>
      <section>
        <b>Signal history</b>
        <small>Telegram · {d.delivery}</small>
      </section>
      <div className="history">
        {!d.history.length && (
          <p>No changes yet. Price alerts work independently of the setup.</p>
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
            set("Telegram accepted the test message.");
          } catch (e) {
            set((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        {busy ? "Sending…" : "Test Telegram"}
      </button>
      <p role="status">
        {d.telegram
          ? message
          : "Set bot token and chat ID in .env to enable Telegram."}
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
          <label>NOBITEX &nbsp; / &nbsp; ETHEREUM</label>
          <h1>
            ETH <span>/ USDT</span> &nbsp; {fmt(d.price)}
          </h1>
          <small>
            {fmt(delta)}% from {side === "Long" ? "resistance" : "support"} at{" "}
            {fmt(r.level)}
          </small>
        </div>
        <small>{stamp(d.asOf)} · Tehran</small>
      </section>
      {!technical && (
        <article className="brief">
          <b>What’s happening</b>
          <p>{reading(d.metrics)}</p>
          {directions.map((dir) => (
            <p key={dir}>
              <strong>
                {dir} · {d.states[dir].stage}
              </strong>{" "}
              &nbsp; {explain(dir, d.states[dir].stage, d.settings)}
            </p>
          ))}
          {d.settings.position ? (
            <b>{risk(d.settings, d.price)}</b>
          ) : (
            <button className="primary" onClick={configure}>
              Add my position
            </button>
          )}
        </article>
      )}
      <div className="grid">
        <article>
          <section>
            <b>Price & volume</b>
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
              Last close {fmt(m.close)} ·{" "}
              {live && f ? "Last bar still forming" : "Closed candles only"}
            </small>
            <label className="inline">
              <input
                type="checkbox"
                checked={live}
                onChange={() => toggle(!live)}
              />
              Live candle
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
            <b>Setup monitor</b>
            <div>
              {directions.map((x) => (
                <button
                  key={x}
                  className={side === x ? "selected" : ""}
                  onClick={() => choose(x)}
                >
                  {x}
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
          <h3>Where price has turned</h3>
          <p>
            Buyers previously stepped in near support. Sellers stepped in near
            resistance. These hourly turning points can break. They don’t change
            your strategy automatically.
          </p>
          {(["below", "above"] as const).map((key) => (
            <div key={key}>
              <b>{key === "below" ? "Support below" : "Resistance above"}</b>
              <section className="zones">
                {d.zones[key].length ? (
                  d.zones[key].map((z) => (
                    <span key={z.value}>
                      {fmt(z.value)}{" "}
                      <small>
                        {z.hits} pivot{z.hits === 1 ? "" : "s"}
                      </small>
                    </span>
                  ))
                ) : (
                  <p>No recent turns found</p>
                )}
              </section>
            </div>
          ))}
          <details>
            <summary>How to read the indicators</summary>
            {columns.map(([k, label, tip]) => (
              <p key={k}>
                <b>{label}</b> · {tip}
              </p>
            ))}
          </details>
        </article>
        {technical ? (
          <article>
            <h3>Strategy reference</h3>
            {directions.map((x) => (
              <p key={x}>
                <b>
                  {x} · {d.states[x].stage}
                </b>
                <br />
                {explain(x, d.states[x].stage, d.settings)}
              </p>
            ))}
            <p>
              Personal position and alert history are hidden on this tab. The
              configured levels are visible.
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
function App() {
  const [page, go] = useState<(typeof pages)[number]>("Overview"),
    [d, set] = useState<Dashboard>(),
    [online, connect] = useState(false),
    [now, clock] = useState(Date.now() / 1000),
    [alerts, enable] = useState(
      localStorage.alerts === "on" &&
        window.Notification?.permission === "granted",
    );
  useEffect(() => {
    const socket = io();
    socket
      .on("connect", () => connect(true))
      .on("disconnect", () => connect(false))
      .on("snapshot", set)
      .on("alert", (n: Notice) => {
        if (
          localStorage.alerts === "on" &&
          window.Notification?.permission === "granted"
        )
          new Notification("ETH/USDT · " + n.title, {
            body: fmt(n.price) + " USDT · " + n.body,
            tag: n.title + n.time,
          });
      });
    const timer = setInterval(() => clock(Date.now() / 1000), 5000);
    return () => {
      socket.disconnect();
      clearInterval(timer);
    };
  }, []);
  async function toggle() {
    if (
      !alerts &&
      (!window.Notification ||
        (await Notification.requestPermission()) !== "granted")
    )
      return alert("Allow notifications on localhost first.");
    localStorage.alerts = alerts ? "off" : "on";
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
              ? "Live"
              : d?.status === "Connecting"
                ? "Connecting"
                : "Paused"}
          </small>
          <button onClick={toggle}>
            {alerts ? <BellRing size={16} /> : <Bell size={16} />} Browser{" "}
            {alerts ? "on" : "off"}
          </button>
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
                {x}
              </button>
            );
          })}
        </div>
        {!live && (
          <p className="bad">
            {d?.reason || "Waiting for current market data"} ·{" "}
            {d?.bars ? "Last known values only. " : ""}Retrying automatically.
          </p>
        )}
        {d?.settings &&
          (page === "Settings" ? (
            <SettingsPanel s={d.settings} done={() => go("Overview")} />
          ) : page === "Backtest" ? (
            <Backtest />
          ) : d.bars && d.asOf > 0 ? (
            <Market
              d={d}
              technical={page === "Technical"}
              configure={() => go("Settings")}
            />
          ) : (
            <p>Loading closed candles…</p>
          ))}
        <p>
          Read-only · Estimates in USDT · Tehran time ·{" "}
          <a href="https://www.tradingview.com/">
            TradingView Lightweight Charts™ © 2026 TradingView, Inc.
          </a>
        </p>
      </main>
    </>
  );
}
createRoot(document.querySelector("#root")!).render(<App />);
