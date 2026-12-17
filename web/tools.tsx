import { useState } from "react";
import {
  type Settings,
  type Dashboard,
  type Side,
  type Result,
  type Position,
  sign,
  pnl,
  distance,
  levels,
  explain,
} from "../src/model";
export const fmt = (v: number) =>
  !Number.isFinite(v)
    ? "—"
    : v.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
export const stamp = (time: number) =>
  new Date(time * 1000).toLocaleString("en-GB", {
    timeZone: "Asia/Tehran",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
export async function post(url: string, body: unknown) {
  const r = await fetch("/api/" + url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-sentinel": "local" },
    body: JSON.stringify(body),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Request failed");
  return result;
}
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
        type="number"
        step="any"
        {...{ name, min, max, required }}
        defaultValue={value}
      />
    </label>
  );
}
export function SettingsPanel({ s, done }: { s: Settings; done: () => void }) {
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
              .split(/[,\s]+/)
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
          <h3>My position</h3>
          <label className="inline">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />{" "}
            Monitor an open position
          </label>
          <p>
            Copy these numbers from ETH/USDT in Nobitex. Update them manually
            after any change. Turning monitoring off and saving removes this
            position.
          </p>
          {active && (
            <div className="form">
              <label>
                Direction
                <select name="side" defaultValue={p?.side ?? "Short"}>
                  <option>Short</option>
                  <option>Long</option>
                </select>
              </label>
              {field("entry", "Entry price · USDT", p?.entry)}
              {field("size", "Full size · ETH", p?.size)}
              {field("margin", "Margin · USDT", p?.margin)}
              {field("leverage", "Leverage ×", p?.leverage, 1, 125)}
              {field(
                "liquidation",
                "Exchange liquidation price",
                p?.liquidation,
              )}
            </div>
          )}
          <p>
            Use the full ETH amount. Leverage is already reflected in size. The
            exchange may use a different price for liquidation.
          </p>
        </article>
        <article>
          <h3>Alerts & reports</h3>
          <label>
            Price crossings in either direction
            <input
              name="prices"
              defaultValue={s.prices.join(", ")}
              placeholder="Separate prices with commas"
            />
          </label>
          <p>
            Up to 20 prices. Crossings use sampled prices and can miss brief
            spikes.
          </p>
          <div className="form">
            {field("warning", "Liquidation warning %", s.warning, 0.1, 100)}
            <label>
              Market summary
              <select name="summary" defaultValue={s.summary}>
                {[0, 15, 30, 60, 240, 1440].map((x) => (
                  <option key={x} value={x}>
                    {x ? x + " min" : "Off"}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="inline">
            <input name="startup" type="checkbox" defaultChecked={s.startup} />{" "}
            Send Telegram on startup
          </label>
          <p>
            Configured Telegram receives market events and proximity warnings.
            Entry, size, margin and profit stay local.
          </p>
        </article>
        <article className="wide">
          <h3>Strategy settings</h3>
          <p>
            Resistance is the ceiling buyers need to break. Support is the floor
            sellers need to break. Changing these rules rebuilds both setups
            from available recent candles, without sending old alerts.
          </p>
          <div className="form">
            {field("level", "Long resistance", s.level)}
            {field("support", "Short support", s.support)}
            {field("volume", "Minimum volume × average", s.volume, 0.1, 20)}
            {field("body", "Minimum candle body %", s.body, 0, 100)}
            {field("hours", "Hours to confirm", s.hours, 1, 48)}
          </div>
          <p>
            Higher volume and body thresholds filter out smaller moves. Retest
            and cancellation prices scale with the levels. Editing these levels
            does not edit your price alerts.
          </p>
          {error && (
            <p role="alert" className="bad">
              {error}
            </p>
          )}
          <button className="primary">Save settings</button>
        </article>
      </div>
    </form>
  );
}
export function PositionPanel({ d, p }: { d: Dashboard; p: Position }) {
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
    { name: "Close now", v: d.price },
    ...favorable.map((z, i) => ({
      name: (p.side === "Short" ? "Support " : "Resistance ") + (i + 1),
      v: z.value,
    })),
    { name: "Break even before costs", v: p.entry },
    { name: "Opposite trigger", v: r.trigger },
    {
      name: "Warning boundary",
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
            {p.side} · {p.size} ETH at {fmt(p.entry)} · {p.leverage}×
          </h3>
          <b className={current < 0 ? "bad" : "ok"}>
            {fmt(current)} USDT · {fmt((100 * current) / p.margin)}% of margin
          </b>
        </section>
        <p>
          {gap <= 0
            ? "The entered liquidation level has been reached. Check the exchange before relying on any scenarios."
            : (p.side === "Short"
                ? "A rise hurts your short. A drop reduces losses or adds profit."
                : "A drop hurts your long. A rise reduces losses or adds profit.") +
              " Each 10 USDT move changes gross profit by " +
              fmt(p.size * 10) +
              " USDT."}
        </p>
        <b className={gap <= d.settings.warning ? "bad" : ""}>
          {fmt(Math.max(0, gap))}% to entered liquidation at{" "}
          {fmt(p.liquidation)} · Margin {fmt(p.margin)} USDT
        </b>
        {gap > 0 && (
          <>
            <h3>What if I close?</h3>
            <p>
              These are comparison prices. Previous turning points can fail. The
              opposite trigger alone cannot confirm a reversal.
            </p>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Exit price</th>
                    <th>Profit / loss</th>
                    <th>Change vs now</th>
                    <th>Margin left</th>
                    <th>To liquidation</th>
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
              USDT estimates for the full position before fees, borrowing costs
              and slippage. Liquidation distance uses the manually entered
              price. Actual account values can differ.
            </p>
          </>
        )}
      </article>
      {gap > 0 && (
        <article className="wide">
          <h3>Separate decision · Switch to {side.toLowerCase()}?</h3>
          <p>
            {d.states[side].stage} ·{" "}
            {explain(side, d.states[side].stage, d.settings)} Closing now would
            realize {fmt(current)} USDT before costs. Staying flat leaves no
            further ETH exposure.
          </p>
          <p>
            Simulate a new {side.toLowerCase()} at {fmt(d.price)}. Enter the new
            order’s margin and a possible future price. Copy the new liquidation
            price from an exchange preview if available.
          </p>
          <div className="form">
            {[
              ["New margin · USDT", budget, setBudget],
              ["Future price", target, setTarget],
              ["New liquidation · optional", liq, setLiq],
            ].map(([label, v, fn]) => (
              <label key={String(label)}>
                {String(label)}
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={String(v)}
                  onChange={(e) => (fn as (v: string) => void)(e.target.value)}
                />
              </label>
            ))}
            <label>
              Leverage ×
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
                "This path reaches the new liquidation level first."
              ) : (
                <>
                  New gross P/L {fmt(delta)} USDT · Combined{" "}
                  {fmt(current + delta)} USDT · A 1% adverse move costs{" "}
                  {fmt(amount * lev * 0.01)} USDT.
                </>
              )}
              <br />
              {validLiq
                ? fmt(Math.abs(limit / d.price - 1) * 100) +
                  "% to new liquidation."
                : "New liquidation risk unknown. Supply a valid price on the adverse side."}
              {amount > p.margin + current
                ? " This exceeds the estimated remaining margin."
                : ""}
            </div>
          )}
          <p>
            Hypothetical leverage only. Your exchange may offer different
            limits. A trade could be liquidated before reaching the selected
            price.
          </p>
        </article>
      )}
    </>
  );
}
export function Backtest() {
  const [result, set] = useState<Result>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  return (
    <article>
      <h3>Historical test</h3>
      <p>
        Replay your saved rules on closed candles. Enter at the next 15-minute
        open after confirmation and exit after a fixed time. One trade at a
        time, using 1× exposure. Costs apply on both entry and exit.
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
            Direction
            <select name="side">
              <option>Long</option>
              <option>Short</option>
            </select>
          </label>
          <label>
            Days requested
            <select name="days">
              <option>3</option>
              <option>7</option>
              <option>14</option>
            </select>
          </label>
          <label>
            Hours held
            <select name="hold" defaultValue="4">
              {[1, 4, 8, 12, 24].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {field("cost", "Fees + slippage per side %", 0.2, 0, 5)}
          <button className="primary">
            {busy ? "Replaying…" : "Run test"}
          </button>
        </fieldset>
      </form>
      {error && <p className="bad">{error}</p>}
      {result && (
        <>
          <h3>
            {result.side} · {result.count} confirmations ·{" "}
            {result.trades.length} completed trades
          </h3>
          <p>
            Actual coverage {stamp(result.start)} – {stamp(result.end)} Tehran ·{" "}
            {((result.end - result.start) / 86400).toFixed(2)} days. Exchange
            history may be shorter than requested. Overlapping and unfinished
            trades are excluded.
          </p>
          {result.winRate === null ? (
            <p>No completed trades. There is no performance estimate.</p>
          ) : (
            <>
              <div className="stage">
                Profitable trades {fmt(result.winRate)}% · Compounded return{" "}
                {fmt(result.total)}% · Largest decline between closed trades{" "}
                {fmt(result.drawdown)}%
              </div>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Opened</th>
                      <th>Entry</th>
                      <th>Exit</th>
                      <th>Return after costs</th>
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
        Small samples can mislead. Fixed levels chosen today introduce hindsight
        bias. This test excludes financing, liquidation and price moves within a
        trade. Past outcomes do not predict your next trade.
      </p>
    </article>
  );
}
