import { useEffect, useState } from "react";
import { useCopy } from "./account";
import {
  basic,
  clocks,
  events,
  horizons,
  methods,
  outcome,
  risks,
  styles,
  type Horizon,
  type Plan,
} from "../src/lens";
import {
  directions,
  sign,
  type Dashboard,
  type Settings,
  type Position,
} from "../src/model";
import type { Study } from "../src/studies";
import { decision } from "../src/decisions";
import type { Message } from "../src/i18n";
import type { Comparison } from "../src/research";
import type { RadarRow } from "../src/radar";
import type { Paper } from "../src/logbook";
import { pair } from "../src/pairs";
import { Skeleton } from "./Skeleton";
import { precision } from "../src/pairs";
const fmt = (n: number) =>
  Number.isFinite(n)
    ? n.toLocaleString("en-US", { maximumFractionDigits: precision(n) })
    : "—";
function useLens() {
  const copy = useCopy();
  return {
    ...copy,
    l: (name: string, params?: Record<string, string | number>) =>
      copy.t(("lens." + name) as Message, params),
  };
}
export function Choices({
  value,
  change,
}: {
  value: Plan;
  change: (p: Plan) => void;
}) {
  const { l } = useLens();
  const patch = (delta: Partial<Plan>) => change({ ...value, ...delta });
  return (
    <details>
      <summary>{l("advanced")}</summary>
      <div className="form">
        {(["style", "risk"] as const).map((key) => (
          <label key={key}>
            {l(key)}
            <select
              value={value[key]}
              onChange={(e) => patch({ [key]: e.target.value })}
            >
              {(key === "style" ? styles : risks).map((v) => (
                <option key={v} value={v}>
                  {l(v)}
                </option>
              ))}
            </select>
          </label>
        ))}
        {(["quality", "rr", "fee", "carry", "budget"] as const).map(
          (key, i) => (
            <label key={key}>
              {l(key)}
              <input
                type="number"
                step="any"
                min={0}
                required
                max={[100, 50, 5, 1e12, 1e12][i]}
                defaultValue={value[key]}
                onChange={(e) => patch({ [key]: Number(e.target.value) })}
              />
            </label>
          ),
        )}
        <label>
          {l("since")}
          <input
            type="datetime-local"
            defaultValue={
              value.since
                ? new Date(
                    value.since * 1000 -
                      new Date(value.since * 1000).getTimezoneOffset() * 60000,
                  )
                    .toISOString()
                    .slice(0, 16)
                : ""
            }
            onChange={(e) =>
              patch({
                since: e.target.value ? Date.parse(e.target.value) / 1000 : 0,
              })
            }
          />
        </label>
      </div>
      <label className="switch-row">
        {l("counter")}
        <input
          type="checkbox"
          checked={value.counter}
          onChange={(e) => patch({ counter: e.target.checked })}
        />
      </label>
      {(["frames", "methods", "alerts"] as const).map((key) => (
        <details key={key}>
          <summary>
            {l(key)} · {value[key].length}
          </summary>
          <div className="choice-grid">
            {(key === "frames"
              ? horizons
              : key === "methods"
                ? methods
                : events
            ).map((v) => {
              const list: string[] = value[key],
                on = list.includes(v);
              return (
                <label key={v} className="switch-row">
                  <bdi>
                    {key === "frames"
                      ? v
                      : l(key === "methods" ? v : "alert." + v)}
                  </bdi>
                  <input
                    type="checkbox"
                    disabled={key === "frames" && on && list.length === 1}
                    checked={on}
                    onChange={() =>
                      patch({
                        [key]: on ? list.filter((x) => x !== v) : [...list, v],
                      })
                    }
                  />
                </label>
              );
            })}
          </div>
        </details>
      ))}
    </details>
  );
}
export function ClockPicker({
  frame,
  set,
}: {
  frame: Horizon;
  set: (v: Horizon) => void;
}) {
  return (
    <div className="clock-picker" dir="ltr">
      {horizons.map((f) => (
        <button
          type="button"
          key={f}
          aria-pressed={frame === f}
          className={frame === f ? "selected" : ""}
          onClick={() => set(f)}
        >
          {f}
        </button>
      ))}
    </div>
  );
}
function Values({ rows }: { rows: Record<string, number | null | undefined> }) {
  return (
    <dl className="value-grid">
      {Object.entries(rows).map(([name, value]) => (
        <div key={name}>
          <dt>
            <bdi>{name}</bdi>
          </dt>
          <dd dir="ltr">{value == null ? "—" : fmt(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
function Simulator({
  p,
  c,
  x,
  price,
  base,
  bars,
}: {
  p: Position;
  c: Plan;
  x: Study;
  price: number;
  base: string;
  bars: Dashboard["bars"]["1h"];
}) {
  const { l, t } = useLens();
  const [amount, portion] = useState(100),
    [at, set] = useState<number>();
  const k = sign(p.side),
    val = at ?? price,
    now = outcome(p, price, c),
    r = outcome(p, val, c, amount / 100);
  const exits = k > 0 ? x.above : x.below;
  const extreme = bars
    .filter((b) => c.since && b.time >= c.since)
    .map((b) => (k > 0 ? b.high : -b.low));
  const trail = k * (Math.max(k * price, ...extreme) - 2 * x.atr);
  const buffer = (k * (price - p.liquidation)) / x.atr;
  const stop = decision(x, { [x.f]: x }, p.side, c).stop;
  return (
    <article className="lens">
      <section>
        <b>{l("health")}</b>
        <bdi>
          {t(p.side)} · {x.f}
        </bdi>
      </section>
      <div
        className={
          buffer < 2 || (c.budget && now.net <= -c.budget) ? "bad" : ""
        }
      >
        {buffer <= 0
          ? t("risk.reached")
          : buffer < 2 || (c.budget && now.net <= -c.budget)
            ? l("warning")
            : x.trend * k < 0
              ? l("adverse")
              : x.trend * k > 0
                ? l("aligned")
                : l("changing")}
      </div>
      <Values
        rows={{
          [l("net")]: now.net,
          [l("even")]: now.even,
          [l("liq")]: buffer,
          [l("stop")]: k * (stop - p.liquidation) > 0 ? stop : null,
          [l("trail")]:
            trail > 0 && k * (trail - p.liquidation) > 0 ? trail : null,
          ["+1% / " + l("net")]: outcome(p, price * 1.01, c).net,
        }}
      />
      {exits.map((z, i) => (
        <button key={i} className="exit-line" onClick={() => set(z.value)}>
          <span>{l(risks[i])}</span>
          <bdi dir="ltr">{fmt(z.value)}</bdi>
          <bdi dir="ltr">
            {fmt(outcome(p, z.value, c).net)} {l("unit")}
          </bdi>
        </button>
      ))}
      <details>
        <summary>{l("simulation")}</summary>
        <div className="form">
          <label>
            {l("hypothesis")}
            <input
              type="number"
              min="0"
              step="any"
              value={val || ""}
              onChange={(e) => set(Math.max(0, Number(e.target.value)))}
            />
          </label>
          <label>
            {l("fraction")}
            <select
              value={amount}
              onChange={(e) => portion(Number(e.target.value))}
            >
              {[25, 50, 75, 100].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </div>
        <input
          aria-label={l("hypothesis")}
          type="range"
          min={price * 0.5}
          max={price * 1.5}
          step={price / 1000}
          value={val}
          onChange={(e) => set(+e.target.value)}
        />
        {k * (val - p.liquidation) <= 0 ? (
          <p className="bad">{t("risk.reached")}</p>
        ) : (
          <Values
            rows={{
              [l("gross")]: r.gross,
              [l("net")]: r.net,
              [l("roi")]: r.roi,
              [l("remaining") + " · " + base]: r.remaining,
            }}
          />
        )}
      </details>
    </article>
  );
}
export function Lens({
  d,
  technical,
  live,
  frame,
  set,
}: {
  d: Dashboard;
  technical: boolean;
  live: boolean;
  frame: Horizon;
  set: (f: Horizon) => void;
}) {
  const { l, t, stamp } = useLens();
  const c = d.settings.plan ?? basic,
    all = d.studies ?? {},
    x = all[frame],
    p = d.settings.position;
  const [previous] = useState(() => {
    try {
      return Number(localStorage.getItem("visit." + d.profile.id + d.symbol));
    } catch {
      return 0;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("visit." + d.profile.id + d.symbol, String(d.price));
    } catch {}
  }, [d.price, d.symbol, d.profile.id]);
  if (!live) return <p className="bad">{t("app.showingLastKnownValues")}</p>;
  const cases = x ? directions.map((side) => decision(x, all, side, c)) : [];
  return (
    <>
      <article className="lens">
        <section>
          <b>{l("intervals")}</b>
          {previous > 0 && (
            <small>
              {l("now")}{" "}
              <bdi dir="ltr">{fmt(100 * (d.price / previous - 1))}%</bdi>
            </small>
          )}
        </section>
        <div className="horizon-grid" dir="ltr">
          {horizons.map((f) => {
            const s = all[f];
            return (
              <button
                key={f}
                onClick={() => set(f)}
                className={frame === f ? "selected" : ""}
              >
                <b>{f}</b>
                <span
                  dir="auto"
                  className={s?.trend ? (s.trend > 0 ? "ok" : "bad") : ""}
                >
                  {s ? l(s.regime) : "—"}
                </span>
              </button>
            );
          })}
        </div>
        {x && (
          <>
            <p>
              {stamp(x.time)} · {t("app.tehran")} · {l(x.regime)} ·{" "}
              {l(
                x.stats.Histogram! > 0
                  ? "buyers"
                  : x.stats.Histogram! < 0
                    ? "sellers"
                    : "changing",
              )}
            </p>
            {horizons.some((f) => all[f]?.trend === 1) &&
              horizons.some((f) => all[f]?.trend === -1) && (
                <p>{l("conflict")}</p>
              )}
            <div className="tags">
              {(["thin", "shock", "compression", "expanding"] as const)
                .filter((k) => x[k])
                .map((k) => (
                  <span key={k}>{l(k)}</span>
                ))}
            </div>
          </>
        )}
      </article>
      {!x ? (
        <p>{l("missing")}</p>
      ) : (
        <>
          {!technical && p && (
            <Simulator
              key={d.symbol + frame}
              p={p}
              c={c}
              price={d.price}
              x={x}
              base={pair(d.symbol).base}
              bars={d.bars[frame === "1w" ? "1d" : frame]}
            />
          )}
          <article className="lens">
            <section>
              <b>{l("what")}</b>
              <bdi>{frame}</bdi>
            </section>
            {cases.map((v) => (
              <div key={v.side} className="scenario">
                <section>
                  <strong className={v.side === "Long" ? "ok" : "bad"}>
                    {l(v.side)} · {v.score}/100
                  </strong>
                  <small>{l(v.ready ? "ready" : "wait")}</small>
                </section>
                <p>
                  {l(
                    v.ready ? "active" : v.side === "Long" ? "ifUp" : "ifDown",
                    {
                      entry: fmt(v.entry),
                      target: fmt(v.objective),
                      stop: fmt(v.invalid),
                    },
                  )}
                </p>
                {p && !technical && (
                  <small>
                    {l("net")} · {l("target")}{" "}
                    <bdi dir="ltr">
                      {sign(p.side) * (v.objective - p.liquidation) <= 0
                        ? t("risk.reached")
                        : fmt(outcome(p, v.objective, c).net) + " " + l("unit")}
                    </bdi>
                  </small>
                )}
                <small>
                  {v.projected ? l("projection") + " · " : ""}
                  {l("valid")} · {stamp(v.expires)}
                </small>
                <details>
                  <summary>{l("why")}</summary>
                  <p>{v.matched.map((k) => l(k)).join(" · ")}</p>
                  <p>{v.blockers.map((k) => l(k)).join(" · ")}</p>
                  <small>
                    {l("score")} · {l(v.style)}
                  </small>
                  <Values
                    rows={{
                      ...Object.fromEntries(
                        Object.entries(v.parts).map(([k, n]) => [l(k), n]),
                      ),
                      [l("coverage") + " %"]: 100 * v.coverage,
                      [l("reward") + " ×"]: v.rr,
                    }}
                  />
                </details>
              </div>
            ))}
            {!!x.below.length && !!x.above.length && (
              <p>
                {l("between", {
                  a: fmt(x.below[0].low),
                  b: fmt(x.above[0].high),
                })}
              </p>
            )}
            {p && !technical && (
              <p>
                {l("reverse", {
                  net: fmt(outcome(p, d.price, c).net),
                  entry: fmt(cases.find((v) => v.side !== p.side)!.entry),
                })}
              </p>
            )}
          </article>
          <article className="lens">
            <section>
              <b>
                {l("map")} · {frame}
              </b>
              <bdi dir="ltr">
                {fmt(d.price)} {l("unit")}
              </bdi>
            </section>
            {[
              ...x.above.map((z, i) => ({ z, label: "R" + (i + 1) })).reverse(),
              ...x.below.map((z, i) => ({ z, label: "S" + (i + 1) })),
            ].map(({ z, label }) => (
              <details key={label}>
                <summary>
                  <bdi dir="ltr">
                    {label}　{fmt(z.low)} – {fmt(z.high)}　
                    {fmt((z.value / d.price - 1) * 100)}%
                  </bdi>
                </summary>
                <p>
                  {l("hits")} {z.hits} · {l("strength")} {z.strength}/100 ·{" "}
                  {z.why.map((k) => l(k)).join(" · ")}
                </p>
              </details>
            ))}
            {!x.above.length && !x.below.length && (
              <p>{t("app.noRecentTurnsFound")}</p>
            )}
            <details open={technical}>
              <summary>{l("details")}</summary>
              <p>{x.flags.map((k) => l(k)).join(" · ") || "—"}</p>
              <Values rows={x.stats} />
            </details>
            <details open={technical}>
              <summary>{l("context")}</summary>
              <Values
                rows={{
                  [l("breadth")]: d.breadth,
                  [l("quoteGap")]: d.quoteGap,
                  [l("spread")]: d.depth?.spread,
                  [l("imbalance")]: d.depth?.imbalance,
                }}
              />
              {d.context?.map((ref) => {
                const v = ref.frames[frame];
                return (
                  v && (
                    <p key={ref.symbol}>
                      {l("relative")} ·{" "}
                      <bdi dir="ltr">
                        {ref.symbol} · {fmt(v.correlation ?? NaN)} /{" "}
                        {fmt(v.strength)}% · n={v.count}
                      </bdi>
                    </p>
                  )
                );
              })}
            </details>
          </article>
        </>
      )}
    </>
  );
}
function useList<T>(url: string, interval = 0) {
  const [rows, set] = useState<T | null>();
  useEffect(() => {
    let active = true;
    async function run() {
      try {
        const r = await fetch(url);
        if (!r.ok) throw Error();
        const v = await r.json();
        if (active) set(v);
      } catch {
        if (active) set(null);
      }
    }
    void run();
    const id = interval ? setInterval(run, interval) : undefined;
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [url, interval]);
  return rows;
}
export function Journal({ symbol }: { symbol: string }) {
  const { stamp, l, t } = useLens(),
    rows = useList<Paper[]>("/api/paper?symbol=" + symbol, 30000);
  const [frame, set] = useState<Horizon>("1h");
  return (
    <article className="lens">
      <h3>{l("journal")}</h3>
      <ClockPicker frame={frame} set={set} />
      {rows === undefined ? (
        <Skeleton label={t("app.loading")} />
      ) : !rows ? (
        <p>{t("account.requestFailedPleaseRetry")}</p>
      ) : (
        <>
          {directions.map((side) => {
            const done = rows.filter(
              (v) => v.frame === frame && v.side === side && v.net != null,
            );
            return (
              <p key={side}>
                {t(side)} · {l("n")} {done.length} · {l("expectancy")}{" "}
                <bdi dir="ltr">
                  {done.length
                    ? fmt(done.reduce((a, b) => a + b.net!, 0) / done.length) +
                      "%"
                    : "—"}
                </bdi>
              </p>
            );
          })}
          {rows
            .filter((v) => v.frame === frame)
            .slice(0, 30)
            .map((a) => (
              <details key={a.side + a.time}>
                <summary>
                  {stamp(a.time)} · {l(a.side)} ·{" "}
                  {l(a.result ?? (a.active ? "running" : "pending"))}
                </summary>
                <p>
                  {l("active", {
                    entry: fmt(a.entry),
                    target: fmt(a.target),
                    stop: fmt(a.stop),
                  })}
                </p>
                <p>
                  {l(a.regime)} · {a.strategy.map((k) => l(k)).join(" · ")}{" "}
                  {a.signals.map((k) => l(k)).join(" · ")}
                </p>
                <small>
                  {stamp(a.end ?? a.expires)} ·{" "}
                  {a.net != null ? fmt(a.net) + "%" : "—"}
                </small>
              </details>
            ))}
        </>
      )}
    </article>
  );
}
export function Scanner({ select }: { select: (s: string) => void }) {
  const { l, t, stamp } = useLens(),
    data = useList<{ rows: RadarRow[]; time: number }>("/api/radar", 10000);
  const [q, search] = useState(""),
    [key, sort] = useState<"range" | "move" | "volume" | "change" | "spread">(
      "range",
    ),
    [limit, more] = useState(12);
  const rows =
    data?.rows
      .filter((v) => v.symbol.includes(q.toUpperCase().replace("/", "")))
      .sort((a, b) =>
        key === "spread"
          ? (a.spread ?? Infinity) - (b.spread ?? Infinity)
          : Math.abs(b[key] ?? 0) - Math.abs(a[key] ?? 0),
      ) ?? [];
  const labels = [
    t("market"),
    t("app.close"),
    l("move"),
    l("change"),
    l("rangePct"),
    l("turnover"),
    l("spread"),
  ];
  return (
    <article className="lens scanner">
      <section>
        <b>
          {l("radar")} · {rows.length}
        </b>
        <small>{data?.time ? stamp(data.time) : "—"}</small>
      </section>
      <div className="form">
        <input
          type="search"
          aria-label={l("search")}
          placeholder={l("search")}
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label={l("radar")}
          value={key}
          onChange={(e) => sort(e.target.value as typeof key)}
        >
          {(["range", "move", "volume", "change", "spread"] as const).map(
            (k) => (
              <option key={k} value={k}>
                {l(
                  k === "range" ? "rangePct" : k === "volume" ? "turnover" : k,
                )}
              </option>
            ),
          )}
        </select>
      </div>
      {data === undefined ? (
        <Skeleton label={t("app.loading")} />
      ) : !data || Date.now() / 1000 - data.time > 45 ? (
        <p className="bad">{t("app.paused")}</p>
      ) : !rows.length ? (
        <p>{t("market.empty")}</p>
      ) : (
        <div className="scanner-results">
          <table>
            <thead>
              <tr>
                {labels.map((v) => (
                  <th key={v}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((r) => (
                <tr key={r.symbol}>
                  <td>
                    <button
                      className="jump"
                      dir="ltr"
                      onClick={() => select(r.symbol)}
                    >
                      {pair(r.symbol).label}
                    </button>
                  </td>
                  {[r.price, r.move, r.change, r.range, r.volume, r.spread].map(
                    (n, i) => (
                      <td
                        key={i}
                        className={
                          n && [1, 2].includes(i) ? (n > 0 ? "ok" : "bad") : ""
                        }
                      >
                        <span className="scanner-label">{labels[i + 1]}</span>
                        <bdi dir="ltr">{fmt(n ?? NaN)}</bdi>
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > limit && (
        <button onClick={() => more(limit + 25)}>{l("more")}</button>
      )}
    </article>
  );
}
export function Results({ data }: { data: Comparison }) {
  const { l, stamp } = useLens();
  if (!data) return <p>{l("missing")}</p>;
  return (
    <>
      <h3>
        {l("research")} · {data.frame}
      </h3>
      <small>
        {stamp(data.begin)} – {stamp(data.end)}
      </small>
      <p>{l("limited")}</p>
      {data.results.map(({ name, holdout, regimes, ...stats }) => (
        <details key={name}>
          <summary>
            {l(name)} · {stats.n} · <bdi dir="ltr">{fmt(stats.total)}%</bdi>
          </summary>
          <Values
            rows={Object.fromEntries(
              Object.entries(stats).map(([k, n]) => [l(k), n]),
            )}
          />
          <p>
            {l("holdout")} · {holdout.n} · {fmt(holdout.total)}%
          </p>
          {regimes.map((r) => (
            <small key={r.name}>
              {l(r.name)} · {r.n} · {fmt(r.total)}%
            </small>
          ))}
        </details>
      ))}
      <h3>{l("walk")}</h3>
      {data.walk.map((v, i) => (
        <p key={i}>
          {stamp(v.from)} · {v.name ? l(v.name) : "—"} · {v.n} · {fmt(v.total)}%
        </p>
      ))}
    </>
  );
}
