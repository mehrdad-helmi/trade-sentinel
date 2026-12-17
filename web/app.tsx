import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import {
  CandlestickSeries,
  HistogramSeries,
  createChart,
  LineStyle,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  Radar,
  Bell,
  BellRing,
  Check,
  Radio,
  Clock3,
  ChevronRight,
} from "lucide-react";
import type {
  History,
  Frame,
  State,
  Event,
  Metrics,
  rules,
  Bar,
} from "../src/engine";
import "./style.css";

type Data = {
  state: State;
  events: Event[];
  asOf: number;
  config: ReturnType<typeof rules>;
  telegram: boolean;
  status: string;
  reason?: string;
  deliveryError?: boolean;
  price: number;
  bars: History;
  metrics: Record<Frame, Metrics>;
};
const num = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const stamp = (s: number) =>
  new Date(s * 1000).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Tehran",
  });
function Chart({ bars, level }: { bars: Bar[]; level: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const last = bars.at(-1)!;
  useEffect(() => {
    const chart = createChart(ref.current!, {
      autoSize: true,
      layout: { textColor: "#67728a", fontSize: 11 },
      grid: { vertLines: { visible: false }, horzLines: { color: "#eff1f6" } },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: { top: 0.09, bottom: 0.23 },
      },
      timeScale: { borderVisible: false, timeVisible: true, rightOffset: 5 },
    });
    const up = "#07967d",
      down = "#e55565";
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: up,
      downColor: down,
      borderVisible: false,
      wickUpColor: up,
      wickDownColor: down,
    });
    const vol = chart.addSeries(HistogramSeries, {
      priceScaleId: "volume",
      priceFormat: { type: "volume" },
      lastValueVisible: false,
      priceLineVisible: false,
    });
    vol.priceScale().applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    const data = bars.map((b) => ({
      ...b,
      time: (b.time + 12600) as UTCTimestamp,
    }));
    candles.setData(data);
    vol.setData(
      data.map((b) => ({
        time: b.time,
        value: b.volume,
        color: b.close >= b.open ? up + "55" : down + "55",
      })),
    );
    candles.createPriceLine({
      price: level,
      color: "#6550dd",
      lineStyle: LineStyle.Dashed,
      lineWidth: 2,
      title: "Level",
    });
    chart
      .timeScale()
      .setVisibleLogicalRange({ from: data.length - 81, to: data.length + 5 });
    return () => chart.remove();
  }, [last.time, level, bars.length]);
  return <div className="plot" ref={ref} />;
}
function App() {
  const [data, set] = useState<Data>(),
    [frame, select] = useState<Frame>("1h"),
    [online, connect] = useState(false),
    [now, clock] = useState(Date.now() / 1000);
  const [alerts, enable] = useState(
    localStorage.alerts === "on" &&
      window.Notification?.permission === "granted",
  );
  useEffect(() => {
    const socket = io();
    socket
      .on("connect", () => connect(true))
      .on("disconnect", () => connect(false))
      .on("snapshot", set)
      .on("alert", (e: Event) => {
        if (
          localStorage.alerts === "on" &&
          window.Notification?.permission === "granted"
        )
          new Notification("ETH/USDT · " + e.stage, {
            body: num(e.price) + " USDT · " + stamp(e.time),
            tag: "sentinel-" + e.time,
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
      return alert("Allow browser notifications on localhost or HTTPS first.");
    localStorage.alerts = alerts ? "off" : "on";
    enable(!alerts);
  }
  const live = online && data?.status === "Live" && now - data.asOf < 45;
  if (!data?.bars)
    return (
      <main>
        <h2>Trade Sentinel</h2>
        {data?.reason || "Connecting to Nobitex…"} · Retrying automatically
      </main>
    );
  const { config: r, metrics, state, bars, price } = data,
    m = metrics[frame],
    h = metrics["1h"],
    q = metrics["15m"];
  const change = (price / r.level - 1) * 100;
  const checks: [string, string, boolean][] = [
    [
      "Hourly close",
      num(h.close) + " / " + num(r.trigger),
      h.close > r.trigger,
    ],
    ["Volume · 1h", h.relative.toFixed(2) + "× / 1.5×", h.relative >= 1.5],
    [
      "Body · 1h",
      Math.round(100 * h.body) + "% / 60%",
      h.body >= 0.6 && h.close > bars["1h"].at(-1)!.open,
    ],
    ["RSI · 15m", num(q.rsi), q.rsi >= 50 && q.rsi <= 70],
    ["MACD Δ · 15m", num(q.hist), q.hist > 0],
    ["Above EMA 20 · 15m", num(q.ema20), q.close > q.ema20],
    ["Bearish divergence", q.divergence ? "Detected" : "None", !q.divergence],
  ];
  return (
    <>
      <header>
        <nav>
          <Radar size={28} />
          Trade Sentinel <span className="spacer" />
          <small className={live ? "ok" : "bad"}>
            ● {live ? "Live" : "Offline"}
          </small>
          <button onClick={toggle}>
            {alerts ? <BellRing size={16} /> : <Bell size={16} />} Alerts{" "}
            {alerts ? "on" : "off"}
          </button>
        </nav>
      </header>
      <main>
        {!live && (
          <p className="bad">
            Monitoring interrupted · {data.reason || "Stale connection"} · Last
            known values only
          </p>
        )}
        <section className="title">
          <div>
            <label>NOBITEX &nbsp; / &nbsp; SPOT MARKET</label>
            <h1>
              ETH <span>/ USDT</span> &nbsp; {num(price)}
            </h1>
            <small className={change >= 0 ? "ok" : "bad"}>
              {change > 0 ? "+" : ""}
              {change.toFixed(2)}% from level {num(r.level)}
            </small>
          </div>
          <small>
            <Clock3 size={14} /> {stamp(data.asOf)} · Tehran
          </small>
        </section>
        <div className="grid">
          <article>
            <section>
              <b>Price & volume</b>
              <div>
                {(Object.keys(bars) as Frame[]).map((f) => (
                  <button
                    key={f}
                    className={frame === f ? "selected" : ""}
                    onClick={() => select(f as Frame)}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </section>
            <small>Closed candles · Last close {num(m.close)} USDT</small>
            <Chart key={frame} bars={bars[frame]} level={r.level} />
            <footer>
              <span>
                RSI 14 <b>{num(m.rsi)}</b>
              </span>
              <span>
                MACD <b>{num(m.macd)}</b>
              </span>
              <span>
                ATR 14 <b>{num(m.atr)}</b>
              </span>
              <span>
                VWAP <b>{m.vwap ? num(m.vwap) : "—"}</b>
              </span>
            </footer>
          </article>
          <article>
            <section>
              <b>Breakout monitor</b>
              <Radio size={18} />
            </section>
            <div className="stage">
              <label>LONG SETUP</label>
              <h2>{state.stage}</h2>Retest {num(r.low)} – {num(r.trigger)}
              <br />
              Invalid below {num(r.stop)} · 1h close{" "}
              {state.started && (
                <div>Expires {stamp(state.started + 43200)}</div>
              )}
            </div>
            <label>LATEST CLOSED BARS</label>
            {checks.map(([key, v, ok]) => (
              <section className="row" key={key}>
                {ok ? (
                  <Check size={16} className="ok" />
                ) : (
                  <ChevronRight size={16} color="#acb4c7" />
                )}
                {key}
                <span className="spacer" />
                <small>{v}</small>
              </section>
            ))}
          </article>
          <article>
            <b>Timeframe overview</b>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Interval",
                      "RSI",
                      "MACD Δ",
                      "EMA 20",
                      "EMA 50",
                      "EMA 200",
                      "BB low",
                      "BB high",
                      "Fib 50%",
                      "Fib 61.8%",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(metrics).map(([f, x]) => (
                    <tr key={f}>
                      <td>
                        <button onClick={() => select(f as Frame)}>{f}</button>
                      </td>
                      {[
                        x.rsi,
                        x.hist,
                        x.ema20,
                        x.ema50,
                        x.ema200,
                        x.lower,
                        x.upper,
                        x.fib50,
                        x.fib618,
                      ].map((v, i) => (
                        <td
                          key={i}
                          className={i === 1 ? (v > 0 ? "ok" : "bad") : ""}
                        >
                          {num(v)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
          <article>
            <section>
              <b>Signal history</b>
              <small>
                Telegram{" "}
                {data.deliveryError
                  ? "failed"
                  : data.telegram
                    ? "configured"
                    : "off"}
              </small>
            </section>
            <div className="history">
              {!data.events.length && <p>No setup changes recorded yet.</p>}
              {data.events.map((e) => (
                <p key={e.time + e.stage}>
                  {e.stage} · {num(e.price)}
                  <br />
                  <small>{stamp(e.time)}</small>
                </p>
              ))}
            </div>
          </article>
        </div>
        <p>
          Read-only · All times in Tehran ·{" "}
          <a href="https://www.tradingview.com/">
            TradingView Lightweight Charts™ © 2026 TradingView, Inc.
          </a>
        </p>
      </main>
    </>
  );
}
createRoot(document.querySelector("#root")!).render(<App />);
