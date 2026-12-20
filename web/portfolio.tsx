import { Skeleton } from "./Skeleton";
import { mixed } from "./bidi";
import { Line } from "./line";
import { useEffect, useState, useRef, useCallback } from "react";
import {
  Star,
  ArrowUpRight,
  CheckCheck,
  SlidersHorizontal,
  ChevronDown,
} from "lucide-react";
import {
  portfolio,
  type Summary,
  type Prefs,
  type Row,
} from "../src/portfolio";
import { pair } from "../src/pairs";
import { modes } from "../src/model";
import { post, useCopy } from "./account";
import { fmt } from "./tools";
export function usePortfolio(uid: number) {
  const { lang } = useCopy();
  const [data, set] = useState<Summary>(),
    [failed, fail] = useState(false);
  const current = useRef(0);
  const refresh = useCallback(async () => {
    const n = ++current.current;
    try {
      const res = await fetch("/api/portfolio", {
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 401) window.dispatchEvent(new Event("expired"));
      if (!res.ok) throw Error();
      const value: Summary = await res.json();
      if (value.uid !== uid) {
        window.dispatchEvent(new Event("expired"));
        return;
      }
      if (current.current === n) {
        set(value);
        fail(false);
      }
    } catch {
      if (current.current === n) fail(true);
    }
  }, [uid]);
  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 10000);
    return () => {
      current.current++;
      clearInterval(timer);
    };
  }, [refresh, lang]);
  async function change(path: string, body: unknown) {
    try {
      await post(path, body);
      await refresh();
      return true;
    } catch {
      fail(true);
      return false;
    }
  }
  return {
    data:
      failed && data
        ? {
            ...data,
            rows: data.rows.map((r) => ({
              ...r,
              price: undefined,
              series: [],
            })),
          }
        : data,
    failed,
    change,
    refresh,
  };
}
type Change = ReturnType<typeof usePortfolio>["change"];
export function Favorite({
  symbol,
  on,
  change,
}: {
  symbol: string;
  on: boolean;
  change: Change;
}) {
  const { t } = useCopy();
  const label = t(on ? "unstar" : "star") + " · " + pair(symbol).label;
  return (
    <button
      className="favorite"
      aria-label={label}
      title={label}
      aria-pressed={on}
      onClick={() => change("favorite", { symbol, on: !on })}
    >
      <Star size={19} fill={on ? "currentColor" : "none"} />
    </button>
  );
}
function Gain({ value }: { value: number | null }) {
  return (
    <b
      dir="ltr"
      className={value === null || !value ? "" : value > 0 ? "ok" : "bad"}
    >
      {value === null ? "—" : fmt(value)}
    </b>
  );
}
type Props = { data: Summary; select: (s: string) => void; change: Change };
export function Board({
  data,
  select,
  change,
  inbox,
}: { inbox: () => void } & Props) {
  const { t, stamp } = useCopy();
  const { totals, positions } = portfolio(data.rows);
  const watch = data.rows.filter((r) => r.star);
  function link(r: Row) {
    return (
      <button
        className="jump"
        disabled={!r.active}
        onClick={() => select(r.symbol)}
      >
        <bdi dir="ltr">{pair(r.symbol).label}</bdi>
        <ArrowUpRight size={14} />
      </button>
    );
  }
  return (
    <div className="board">
      <section>
        <h2>{t("portfolio")}</h2>
        <button className="selected" onClick={inbox}>
          {t("notifications")} · {data.messages.filter((m) => !m.read).length}
        </button>
      </section>
      <div className="tiles">
        <article>
          <small>{t("positions")}</small>
          <h2>{positions.length}</h2>
          <small>
            {t("alertsCount")} ·{" "}
            {data.rows.reduce(
              (n, r) => n + (r.active && r.price ? r.prices.length : 0),
              0,
            )}
          </small>
        </article>
        {totals.map(([unit, v]) => (
          <article key={unit}>
            <small>
              {t("profit")} · {unit}
            </small>
            <h2>
              <Gain value={v.missing ? null : v.profit} />
            </h2>
            <small>
              {t("margin")} <bdi dir="ltr">{fmt(v.margin)}</bdi> ·{" "}
              {v.missing ? (
                t("incomplete")
              ) : (
                <bdi dir="ltr">{fmt((100 * v.profit) / v.margin)}%</bdi>
              )}
            </small>
          </article>
        ))}
      </div>
      <article>
        <h3>{t("positions")}</h3>
        <p>{positions.length ? t("sorted") : t("emptyPositions")}</p>
        {positions.map((r) => (
          <div className="holding" key={r.symbol}>
            <div>
              {link(r)}
              <small>
                {t(r.position.side)} ·{" "}
                <bdi dir="ltr">{r.position.leverage}×</bdi> ·{" "}
                <bdi dir="ltr">
                  {fmt(r.position.size)} {pair(r.symbol).base}
                </bdi>
              </small>
            </div>
            <div>
              <small>
                {t("tools.entry")} / {t("price")}
              </small>
              <bdi dir="ltr">
                {fmt(r.position.entry)} / {r.price ? fmt(r.price) : "—"}
              </bdi>
            </div>
            <div>
              <small>{t("margin")}</small>
              {fmt(r.position.margin)}
            </div>
            <div>
              <small>{t("profit")}</small>
              <Gain value={r.profit} />{" "}
              {r.profit !== null && (
                <bdi dir="ltr">
                  ({fmt((100 * r.profit) / r.position.margin)}%)
                </bdi>
              )}
            </div>
            <div className={r.gap !== null && r.gap <= r.warning ? "bad" : ""}>
              <small>{t("liquidation")}</small>
              <bdi dir="ltr">
                {fmt(r.position.liquidation)} ·{" "}
                {r.gap === null ? t("app.paused") : fmt(r.gap) + "%"}
              </bdi>
            </div>
          </div>
        ))}
      </article>
      <h3>
        {t("watchlist")} · {watch.length}
      </h3>
      {!watch.length && <p>{t("emptyWatch")}</p>}
      <div className="tiles">
        {watch.map((r) => (
          <article key={r.symbol}>
            <section>
              {link(r)}
              <Favorite symbol={r.symbol} on change={change} />
            </section>
            <section>
              <b dir="ltr">{r.price ? fmt(r.price) : t("app.paused")}</b>
              <Line values={r.series} />
            </section>
            <small>
              {r.asOf ? stamp(r.asOf) : t("app.connecting")} · {t("hourly")}
            </small>
            {r.price && r.long && r.short && (
              <p>
                {t("Long")} · {t(r.long)}
                <br />
                {t("Short")} · {t(r.short)}
              </p>
            )}
            {r.support && r.level && (
              <small>
                {t("app.support")} {fmt(r.support)} · {t("app.resistance")}{" "}
                {fmt(r.level)}
              </small>
            )}
          </article>
        ))}
      </div>
      <div className="cards">
        <article>
          <h3>{t("levels")}</h3>
          {data.rows.map((r) => (
            <div key={r.symbol} className="levelrow">
              {link(r)}
              <small>
                {r.prices.length ? (
                  <bdi dir="ltr">{r.prices.map(fmt).join(" · ")}</bdi>
                ) : (
                  t("noAlerts")
                )}
                {r.muted ? " · " + t("muted") : ""}
              </small>
              {r.support && r.level && (
                <small>
                  {t("app.support")} {fmt(r.support)} · {t("app.resistance")}{" "}
                  {fmt(r.level)}
                </small>
              )}
            </div>
          ))}
        </article>
        <article>
          <h3>{t("latest")}</h3>
          {data.messages.slice(0, 6).map((m) => (
            <div key={m.id} className="levelrow">
              <small>
                {m.symbol && pair(m.symbol).label} · {stamp(m.time)}
              </small>
              {mixed(m.title)}
            </div>
          ))}
          {!data.messages.length && <p>{t("emptyMessages")}</p>}
          <button onClick={inbox}>{t("notifications")} →</button>
        </article>
      </div>
    </div>
  );
}
export function Inbox({
  data,
  select,
  change,
  current,
}: { current?: string } & Props) {
  const { t, stamp } = useCopy();
  const [symbol, market] = useState(current ?? ""),
    [kind, category] = useState(""),
    [severity, level] = useState(""),
    [only, unread] = useState(false),
    [expanded, expand] = useState(false);
  const filterCount = [!current && symbol, kind, severity].filter(
    Boolean,
  ).length;
  const filtered = data.messages.filter(
    (m) =>
      (!symbol || symbol === m.symbol) &&
      (!kind || m.category === kind) &&
      (!severity || severity === m.severity) &&
      (!only || !m.read),
  );
  return (
    <article className="inbox">
      <section className="inbox-heading">
        <h3>{t("notifications")}</h3>
        <button onClick={() => change("read", { id: 0, seen: true })}>
          <CheckCheck size={17} />
          {t("readAll")}
        </button>
      </section>
      <div className="inbox-toolbar">
        <button
          aria-controls="message-filters"
          aria-expanded={expanded}
          className={expanded || filterCount ? "selected" : ""}
          onClick={() => expand(!expanded)}
        >
          <SlidersHorizontal size={15} />
          {t("messageFilters")}
          {!!filterCount && <b>{filterCount}</b>}
          <ChevronDown size={14} />
        </button>
        <label className="switch-row">
          <input
            type="checkbox"
            checked={only}
            onChange={(e) => unread(e.target.checked)}
          />
          {t("unread")}
        </label>
      </div>
      <div id="message-filters" className="filters" hidden={!expanded}>
        {!current && (
          <select
            aria-label={t("market.select")}
            value={symbol}
            onChange={(e) => market(e.target.value)}
          >
            <option value="">{t("all")}</option>
            {[
              ...new Set(data.messages.map((m) => m.symbol).filter(Boolean)),
            ].map((s) => (
              <option key={s} value={s}>
                {pair(s).label}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label={t("category")}
          value={kind}
          onChange={(e) => category(e.target.value)}
        >
          <option value="">{t("category")}</option>
          {(["risk", "price", "signal", "report"] as const).map((s) => (
            <option key={s} value={s}>
              {t(s)}
            </option>
          ))}
        </select>
        <select
          aria-label={t("severity")}
          value={severity}
          onChange={(e) => level(e.target.value)}
        >
          <option value="">{t("severity")}</option>
          {(["critical", "important", "info"] as const).map((s) => (
            <option key={s} value={s}>
              {t(s)}
            </option>
          ))}
        </select>
        <button
          disabled={!filterCount}
          onClick={() => {
            market(current ?? "");
            category("");
            level("");
          }}
        >
          {t("clearFilters")}
        </button>
      </div>
      {!filtered.length && <p>{t("emptyMessages")}</p>}
      {filtered.map((m) => (
        <div className={"notice " + (m.read ? "" : "fresh")} key={m.id}>
          <section>
            <small className={m.severity === "critical" ? "bad" : ""}>
              {t(m.severity)} · {stamp(m.time)}
            </small>
            <button onClick={() => change("read", { id: m.id, seen: !m.read })}>
              {t(m.read ? "markUnread" : "markRead")}
            </button>
          </section>
          {m.symbol && (
            <button className="jump" onClick={() => select(m.symbol)}>
              <bdi dir="ltr">
                {pair(m.symbol).label} · {fmt(m.price)}
              </bdi>
            </button>
          )}{" "}
          <strong>{mixed(m.title)}</strong>
          <p>{mixed(m.body)}</p>
        </div>
      ))}
    </article>
  );
}
export function Preferences({
  data,
  change,
}: {
  data: Summary;
  change: Change;
}) {
  const { t } = useCopy();
  const [saved, set] = useState(false);
  const p = data.prefs;
  function input(
    key: Exclude<keyof Prefs, "mode">,
    min: number,
    max: number,
    step = 1,
  ) {
    return (
      <label>
        {t(key)}
        <input
          type="number"
          dir="ltr"
          defaultValue={p[key]}
          name={key}
          min={min}
          max={max}
          step={step}
          required
        />
      </label>
    );
  }
  return (
    <>
      <article>
        <form
          onChange={() => set(false)}
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            set(
              await change(
                "preferences",
                Object.fromEntries(
                  Object.keys(p).map((k) => [
                    k,
                    k === "mode" ? f.get(k) : Number(f.get(k)),
                  ]),
                ),
              ),
            );
          }}
        >
          <h3>{t("defaults")}</h3>
          <p>{t("defaultsHint")}</p>
          <div className="form">
            <label>
              {t("mode")}
              <select name="mode" defaultValue={p.mode}>
                {modes.map((m) => (
                  <option key={m} value={m}>
                    {t(m)}
                  </option>
                ))}
              </select>
            </label>
            {input("volume", 0.1, 20, 0.01)}
            {input("body", 0, 100, 0.1)}
            {input("hours", 1, 48)}
          </div>
          <h3>{t("delivery")}</h3>
          <p>{t("quietHint")}</p>
          <div className="form">
            {input("quietStart", 0, 23)}
            {input("quietEnd", 0, 23)}
            {input("cooldown", 0, 1440)}
            <label>
              {t("digest")}
              <select defaultValue={p.digest} name="digest">
                {[0, 60, 240, 1440].map((x) => (
                  <option key={x} value={x}>
                    {x ? x + t("tools.min") : t("tools.off")}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button className="primary">{t("tools.saveSettings")}</button>{" "}
          {saved && <span className="ok">{t("saved")}</span>}
        </form>
      </article>
      {data.admin && <System />}
    </>
  );
}
const fields = [
  "cpu",
  "ram",
  "db",
  "calls",
  "mb",
  "limited",
  "stream",
  "tracked",
  "stale",
  "analysisMs",
  "gaps",
  "failed",
] as const;
function System() {
  const { t } = useCopy();
  const [v, set] = useState<Record<string, number> | null>();
  useEffect(() => {
    const refresh = () =>
      fetch("/api/system")
        .then((r) => (r.ok ? r.json() : null))
        .then(set)
        .catch(() => set(null));
    void refresh();
    const timer = setInterval(refresh, 10000);
    return () => clearInterval(timer);
  }, []);
  return (
    <article>
      <h3>{t("system")}</h3>
      {v === undefined && <Skeleton label={t("app.loading")} />}
      {v === null && (
        <p className="bad">{t("account.requestFailedPleaseRetry")}</p>
      )}
      <div className="tiles">
        {v &&
          fields.map((k) => (
            <div key={k}>
              <small>{t(k)}</small>
              <bdi dir="ltr">
                {k === "stream"
                  ? t(v[k] ? "app.live" : "app.paused")
                  : fmt(v[k])}
              </bdi>
            </div>
          ))}
      </div>
    </article>
  );
}
