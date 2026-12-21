import { Choices, Results } from "./lens";
import { basic, horizons } from "../src/lens";
import { Skeleton } from "./Skeleton";
import { mixed } from "./bidi";
import { Line } from "./line";
import { modes, presets, effective } from "../src/model";
import type { Saved } from "../src/portfolio";
import { pair, precision } from "../src/pairs";
import { useCopy, post } from "./account";
import { description } from "../src/locale";
import { useEffect, useState } from "react";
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
        maximumFractionDigits: precision(v),
      });
function field(
  name: string,
  title: string,
  value?: number,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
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
export function SettingsPanel({
  symbol,
  auto,
  s,
  done,
}: {
  symbol: string;
  auto?: string;
  s: Settings;
  done: () => void;
}) {
  const { t, errorText } = useCopy();
  const [active, setActive] = useState(!!s.position),
    [error, setError] = useState("");
  const [mode, chooseMode] = useState(s.mode ?? "Manual"),
    [plan, setPlan] = useState(s.plan ?? basic);
  const p = s.position;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget),
          n = (key: string) => Number(form.get(key));
        try {
          await post("settings", {
            symbol,
            plan,
            mode: form.get("mode"),
            muted: form.has("muted"),
            alignment: form.has("alignment"),
            liquidity: n("liquidity"),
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
          <h3>{t("tools.myPosition")}</h3>
          <label className="switch-row">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />{" "}
            {t("tools.monitorAnOpenPosition")}
          </label>
          <p>{t("tools.copyPosition")}</p>
          {active && (
            <div className="form">
              <label>
                {t("tools.direction")}
                <select name="side" required defaultValue={p?.side ?? ""}>
                  <option value="" disabled>
                    {t("tools.selectDirection")}
                  </option>
                  <option value="Short">{t("tools.short")}</option>
                  <option value="Long">{t("tools.long")}</option>
                </select>
              </label>
              {field("entry", t("tools.entryPrice"), p?.entry)}
              {field("size", t("tools.fullSize"), p?.size)}
              {field("margin", t("tools.marginAmount"), p?.margin)}
              {field("leverage", t("tools.leverage"), p?.leverage, 1, 125)}
              {field(
                "liquidation",
                t("tools.exchangeLiquidationPrice"),
                p?.liquidation,
              )}
            </div>
          )}
          <p>{t("tools.fullSizeHint")}</p>
        </article>
        <article>
          <h3>{t("tools.alertsReports")}</h3>
          <label>
            {t("tools.priceCrossingsInEitherDirection")}
            <input
              dir="ltr"
              name="prices"
              defaultValue={s.prices.join(", ")}
              placeholder={t("tools.separatePricesWithCommas")}
            />
          </label>
          <p>{t("tools.upTo20PricesCrossingsUse")}</p>
          <div className="form">
            {field(
              "warning",
              t("tools.liquidationWarning"),
              s.warning,
              0.1,
              100,
            )}
            <label>
              {t("tools.marketSummary")}
              <select name="summary" defaultValue={s.summary}>
                {[0, 15, 30, 60, 240, 1440].map((x) => (
                  <option key={x} value={x}>
                    {x ? x + t("tools.min") : t("tools.off")}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="switch-row">
            <input name="startup" type="checkbox" defaultChecked={s.startup} />{" "}
            {t("tools.sendTelegramOnStartup")}
          </label>
          <label className="switch-row">
            <input name="muted" type="checkbox" defaultChecked={s.muted} />
            {t("mute")}
          </label>
          <p>{t("tools.yourLinkedChatReceivesAlertsWithout")}</p>
        </article>
        <article className="wide">
          <h3>{t("tools.strategySettings")}</h3>
          <Config settings={s} changed={chooseMode} />
          <div className="strategy-filters">
            <label>
              <span>
                {t("liquidity")}
                <small>{t("turnoverHint")}</small>
              </span>
              <input
                dir="ltr"
                type="number"
                step="any"
                name="liquidity"
                required
                min={0}
                max={Number.MAX_SAFE_INTEGER}
                defaultValue={s.liquidity ?? 0}
              />
            </label>
            <label className="switch-row">
              <input
                type="checkbox"
                name="alignment"
                defaultChecked={s.alignment}
              />
              <span>
                {t("alignmentTitle")}
                <small>{t("alignmentHint")}</small>
              </span>
            </label>
          </div>
          {mode === "Adaptive" ? (
            <p>
              {t("lens.newLevels")} <bdi dir="ltr">{auto ?? "—"}</bdi>
            </p>
          ) : (
            <p>{t("tools.resistanceIsTheCeilingBuyersNeed")}</p>
          )}
          <fieldset
            className="form"
            hidden={mode === "Adaptive"}
            disabled={mode === "Adaptive"}
          >
            {field("level", t("tools.longResistance"), s.level || undefined)}
            {field("support", t("tools.shortSupport"), s.support || undefined)}
          </fieldset>
          <div className="form">
            {field(
              "volume",
              t("tools.minimumVolumeAverage"),
              s.volume,
              0.1,
              20,
            )}
            {field("body", t("tools.minimumCandleBody"), s.body, 0, 100)}
            {field("hours", t("tools.hoursToConfirm"), s.hours, 1, 48)}
          </div>
          <p>{t("tools.higherVolumeAndBodyThresholdsFilter")}</p>
          <Choices value={plan} change={setPlan} />
          {error && (
            <p role="alert" className="bad">
              {errorText(error)}
            </p>
          )}
          <button className="primary">{t("tools.saveSettings")}</button>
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
    r = levels(effective(d.settings, d.states[side], d.bars["1h"]), side);
  const favorable = p.side === "Short" ? d.zones.below : d.zones.above;
  const rows = [
    { name: t("tools.closeNow"), v: d.price },
    ...favorable.map((z, i) => ({
      name:
        (p.side === "Short" ? t("tools.support") : t("tools.resistance")) +
        (i + 1),
      v: z.value,
    })),
    {
      name: t("tools.breakEvenBeforeCosts"),
      v: p.entry,
    },
    { name: t("tools.oppositeTrigger"), v: r.trigger },
    {
      name: t("tools.warningBoundary"),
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
            {sideText(p.side)} ·{" "}
            <bdi dir="ltr">
              {p.size} {pair(d.symbol).base}
            </bdi>{" "}
            {t("tools.assetAt")} <bdi dir="ltr">{fmt(p.entry)}</bdi> ·{" "}
            <bdi dir="ltr">{p.leverage}×</bdi>
          </h3>
          <b className={current < 0 ? "bad" : "ok"}>
            <bdi dir="ltr">
              {fmt(current)} {pair(d.symbol).quote}
            </bdi>{" "}
            · <bdi dir="ltr">{fmt((100 * current) / p.margin)}%</bdi>{" "}
            {t("tools.ofMargin")}
          </b>
        </section>
        <p>
          {gap <= 0 ? (
            t("tools.theEnteredLiquidationLevelHasBeen")
          ) : (
            <>
              {p.side === "Short"
                ? t("tools.aRiseHurtsYourShortA")
                : t("tools.aDropHurtsYourLongA")}
              {t("tools.grossChange")}
              <bdi dir="ltr">
                {fmt(p.size * 10)} {pair(d.symbol).quote}
              </bdi>
              .
            </>
          )}
        </p>
        <b className={gap <= d.settings.warning ? "bad" : ""}>
          <bdi dir="ltr">{fmt(Math.max(0, gap))}%</bdi>{" "}
          {t("tools.toEnteredLiquidationAt")} {fmt(p.liquidation)}{" "}
          {t("tools.margin")}{" "}
          <bdi dir="ltr">
            {fmt(p.margin)} {pair(d.symbol).quote}
          </bdi>
        </b>
        {gap > 0 && (
          <>
            <h3>{t("tools.whatIfIClose")}</h3>
            <p>{t("tools.theseAreComparisonPricesPreviousTurning")}</p>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>{t("tools.reference")}</th>
                    <th>{t("tools.exitPrice")}</th>
                    <th>{t("tools.profitLoss")}</th>
                    <th>{t("tools.changeVsNow")}</th>
                    <th>{t("tools.marginLeft")}</th>
                    <th>{t("tools.toLiquidation")}</th>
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
                          <td dir="ltr" key={i} className={v < 0 ? "bad" : ""}>
                            {fmt(v)}
                          </td>
                        ))}
                        <td dir="ltr">{fmt(distance(p, x.v))}%</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <p>{t("tools.usdtEstimatesForTheFullPosition")}</p>
          </>
        )}
      </article>
      {gap > 0 && (
        <article className="wide">
          <h3>
            {t("tools.separateDecisionSwitchTo")} {sideText(side)}
            {t("tools.questionMark")}
          </h3>
          <p>
            {stageText(d.states[side].stage)} ·{" "}
            {mixed(
              description(
                side,
                d.states[side],
                effective(d.settings, d.states[side], d.bars["1h"]),
                lang,
                d.symbol,
              ),
            )}{" "}
            {t("tools.closingNowWouldRealize")}{" "}
            <bdi dir="ltr">
              {fmt(current)} {pair(d.symbol).quote}
            </bdi>{" "}
            {t("tools.usdtBeforeCostsStayingFlatLeaves")}
          </p>
          <p>
            {t("tools.simulateANew")} {sideText(side)}{" "}
            {t("tools.atTheCurrentPriceEnterThe")}
          </p>
          <div className="form">
            {[
              [t("tools.newMargin"), budget, setBudget],
              [t("tools.futurePrice"), target, setTarget],
              [t("tools.newLiquidationOptional"), liq, setLiq],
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
              {t("tools.leverage")}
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
                t("tools.thisPathReachesTheNewLiquidation")
              ) : (
                <>
                  {t("tools.newGrossPL")}{" "}
                  <bdi dir="ltr">
                    {fmt(delta)} {pair(d.symbol).quote}
                  </bdi>{" "}
                  {t("tools.usdtCombined")}{" "}
                  <bdi dir="ltr">
                    {fmt(current + delta)} {pair(d.symbol).quote}
                  </bdi>{" "}
                  {t("tools.usdtA1AdverseMoveCosts")}{" "}
                  <bdi dir="ltr">
                    {fmt(amount * lev * 0.01)} {pair(d.symbol).quote}
                  </bdi>
                  .
                </>
              )}
              <br />
              {validLiq ? (
                <>
                  <bdi dir="ltr">
                    {fmt(Math.abs(limit / d.price - 1) * 100)}%
                  </bdi>{" "}
                  {t("tools.toNewLiquidation")}
                </>
              ) : (
                t("tools.newLiquidationRiskUnknownSupplyA")
              )}
              {amount > p.margin + current
                ? t("tools.thisExceedsTheEstimatedRemainingMargin")
                : ""}
            </div>
          )}
          <p>{t("tools.hypotheticalLeverageOnlyYourExchangeMay")}</p>
        </article>
      )}
    </>
  );
}
function Config({
  settings,
  changed,
}: {
  settings: Settings;
  changed?: (m: NonNullable<Settings["mode"]>) => void;
}) {
  const { t } = useCopy();
  const [mode, set] = useState(settings.mode ?? "Manual");
  return (
    <>
      <div className="form">
        <label>
          {t("mode")}
          <select
            name="mode"
            value={mode}
            onChange={(e) => {
              const m = e.target.value as typeof mode;
              set(m);
              changed?.(m);
            }}
          >
            {modes.map((m) => (
              <option key={m} value={m}>
                {t(m)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("preset")}
          <select
            defaultValue=""
            onChange={(e) => {
              const form = e.target.form!;
              const preset =
                presets[e.target.value as keyof typeof presets] ?? settings;
              for (const key of ["volume", "body", "hours"] as const)
                (form.elements.namedItem(key) as HTMLInputElement).value =
                  String(preset[key]);
            }}
          >
            <option value="">{t("custom")}</option>
            {(["Balanced", "Strict", "Flexible"] as const).map((x) => (
              <option value={x} key={x}>
                {t(x)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>{t(`hint.${mode}`)}</p>
    </>
  );
}
export function Backtest({
  symbol,
  settings,
}: {
  symbol: string;
  settings: Settings;
}) {
  const { t, stamp, errorText, sideText } = useCopy();
  const [runs, save] = useState<Saved[]>();
  const load = () =>
    fetch("/api/results")
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(save)
      .catch(() => fail("requestFailed"));
  useEffect(() => {
    void load();
  }, []);
  const [result, set] = useState<Result>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  return (
    <article>
      <h3>{t("tools.historicalTest")}</h3>
      <p>{t("tools.replayYourSavedRulesOnClosed")}</p>
      {settings && (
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
                  symbol,
                  side: f.get("side"),
                  frame: f.get("frame"),
                  funding: Number(f.get("funding")),
                  days: Number(f.get("days")),
                  hold: Number(f.get("hold")),
                  cost: Number(f.get("cost")) + Number(f.get("slippage")),
                  mode: f.get("mode"),
                  hours: Number(f.get("hours")),
                  volume: Number(f.get("volume")),
                  body: Number(f.get("body")),
                  offset: Number(f.get("offset")),
                  target: Number(f.get("target")),
                  stop: Number(f.get("stop")),
                  split: f.has("split"),
                }),
              );
            } catch (e) {
              fail((e as Error).message);
            } finally {
              void load();
              wait(false);
            }
          }}
        >
          <fieldset disabled={busy} className="form">
            <label>
              {t("tools.direction")}
              <select name="side">
                <option value="Long">{t("tools.long")}</option>
                <option value="Short">{t("tools.short")}</option>
              </select>
            </label>
            {field("days", t("tools.daysRequested"), 7, 1, 90)}
            {field("offset", t("offset"), 0, 0, 89)}
            <label>
              {t("tools.hoursHeld")}
              <select name="hold" defaultValue="4">
                {[1, 4, 8, 12, 24, 48, 96, 168].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              {t("lens.research")}
              <select name="frame" defaultValue="1h">
                {horizons.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
            {field("funding", t("lens.funding"), 0, 0, 10)}
            {field("cost", t("fees"), 0.15, 0, 5)}
            {field("slippage", t("slippage"), 0.05, 0, 5)}
            {field("stop", t("stop"), 0, 0, 99)}
            {field("target", t("target"), 0, 0, 99)}
            <div className="wide">
              <Config settings={settings} />
            </div>
            {field("volume", t("volume"), settings.volume, 0.1, 20)}
            {field("body", t("body"), settings.body, 0, 100)}
            {field("hours", t("hours"), settings.hours, 1, 48)}
            <label className="switch-row">
              <input name="split" type="checkbox" />
              {t("split")}
            </label>
            <p className="wide">{t("simulationHint")}</p>
            <button className="primary">
              {busy ? t("tools.replaying") : t("tools.runTest")}
            </button>
          </fieldset>
        </form>
      )}
      {error && <p className="bad">{errorText(error)}</p>}
      {busy && <Skeleton label={t("tools.replaying")} />}
      {result && (
        <>
          <Results data={result.comparison} />
          <h3>{t("lens.baseline")}</h3>
          <h3>
            {sideText(result.side)} · {result.count} {t("tools.confirmations")}{" "}
            {result.trades.length} {t("tools.completedTrades")}
          </h3>
          <p>
            {t("tools.actualCoverage")} {stamp(result.start)} –{" "}
            {stamp(result.end)} {t("tools.tehran")}{" "}
            {((result.end - result.start) / 86400).toFixed(2)}{" "}
            {t("tools.daysExchangeHistoryMayBeShorter")}
          </p>
          {result.winRate === null ? (
            <p>{t("tools.noCompletedTradesThereIsNo")}</p>
          ) : (
            <>
              <div className="stage">
                {t("tools.profitableTrades")}{" "}
                <bdi dir="ltr">{fmt(result.winRate)}%</bdi>{" "}
                {t("tools.compoundedReturn")}{" "}
                <bdi dir="ltr">{fmt(result.total)}%</bdi>{" "}
                {t("tools.largestDeclineBetweenClosedTrades")}{" "}
                <bdi dir="ltr">{fmt(result.drawdown)}%</bdi>{" "}
              </div>
              <p>
                {t("average")} <bdi dir="ltr">{fmt(result.average)}%</bdi> ·{" "}
                {t("factor")}{" "}
                {result.factor === null ? "—" : fmt(result.factor)} ·{" "}
                {t("reward")}{" "}
                {result.reward === null ? "—" : fmt(result.reward)}
              </p>
              {result.splitAt && (
                <p>
                  {t("sample")} · {stamp(result.splitAt)} ·{" "}
                  {result.trades.some((v) => v.time >= result.splitAt!) ? (
                    <bdi dir="ltr">{fmt(result.sample!)}%</bdi>
                  ) : (
                    "—"
                  )}
                </p>
              )}
              <small>
                {t("curve")} ·{" "}
                <bdi dir="ltr">100 → {fmt(result.curve.at(-1)!)}</bdi>
              </small>
              <Line big values={result.curve} />
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>{t("tools.opened")}</th>
                      <th>{t("chart.level")}</th>
                      <th>{t("reason")}</th>
                      <th>{t("tools.entry")}</th>
                      <th>{t("tools.exit")}</th>
                      <th>{t("tools.returnAfterCosts")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.trades.map((trade) => (
                      <tr key={trade.time}>
                        <td>{stamp(trade.time)}</td>
                        <td dir="ltr">{fmt(trade.level)}</td>
                        <td>{t(trade.reason)}</td>
                        <td dir="ltr">{fmt(trade.entry)}</td>
                        <td dir="ltr">{fmt(trade.exit)}</td>
                        <td dir="ltr">{fmt(trade.net)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
      <p>{t("limitations")}</p>
      <h3>{t("compare")}</h3>
      <p>{t("historyHint")}</p>
      {!runs && !error && <Skeleton label={t("app.loading")} />}
      {runs && runs.length > 0 && (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {(
                  [
                    "market",
                    "mode",
                    "range",
                    "tools.completedTrades",
                    "wins",
                    "return",
                    "drawdown",
                    "sample",
                    "average",
                    "factor",
                    "reward",
                    "config",
                  ] as const
                ).map((k) => (
                  <th key={k}>{t(k)}</th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id}>
                  <td>
                    <bdi dir="ltr">{pair(r.symbol).label}</bdi> ·{" "}
                    {t(r.side === "Long" ? "Long" : "Short")}
                  </td>
                  <td>{t(r.config.mode ?? "Manual")}</td>
                  <td>
                    {stamp(r.start)} – {stamp(r.end)}
                  </td>
                  <td dir="ltr">{r.count}</td>
                  <td dir="ltr">
                    {r.winRate === null ? "—" : fmt(r.winRate) + "%"}
                  </td>
                  <td dir="ltr">{r.count ? fmt(r.total) + "%" : "—"}</td>
                  <td dir="ltr">{r.count ? fmt(r.drawdown) + "%" : "—"}</td>
                  <td dir="ltr">
                    {r.sample === undefined ? "—" : fmt(r.sample) + "%"}
                  </td>
                  <td dir="ltr">{r.count ? fmt(r.average) + "%" : "—"}</td>
                  <td dir="ltr">{r.factor == null ? "—" : fmt(r.factor)}</td>
                  <td dir="ltr">{r.reward == null ? "—" : fmt(r.reward)}</td>
                  <td>
                    <details>
                      <summary>
                        <bdi dir="ltr">
                          {r.config.volume}× · {r.config.body}% ·{" "}
                          {r.config.hours}h
                        </bdi>
                      </summary>
                      {t("tools.hoursHeld")} {r.hold} ·{" "}
                      {t("tools.feesSlippagePerSide")}{" "}
                      <bdi dir="ltr">{fmt(r.cost)}%</bdi>
                      <br />
                      {t("stop")} {r.stop} · {t("target")} {r.target}
                      <br />
                      {t("app.support")} {fmt(r.config.support)} ·{" "}
                      {t("app.resistance")} {fmt(r.config.level)}
                      <br />
                      {t("liquidity", { quote: pair(r.symbol).quote })}{" "}
                      {r.config.liquidity ?? 0} · {t("alignment")}{" "}
                      {r.config.alignment ? "✓" : "—"}
                    </details>
                  </td>
                  <td>
                    <button
                      onClick={async () => {
                        try {
                          await post("remove-result", { id: r.id });
                          await load();
                        } catch {
                          fail("requestFailed");
                        }
                      }}
                    >
                      {t("remove")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}
