import { pair, precision } from "../src/pairs";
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
  s,
  done,
}: {
  symbol: string;
  s: Settings;
  done: () => void;
}) {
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
            symbol,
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
          <label className="inline">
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
          <label className="inline">
            <input name="startup" type="checkbox" defaultChecked={s.startup} />{" "}
            {t("tools.sendTelegramOnStartup")}
          </label>
          <p>{t("tools.yourLinkedChatReceivesAlertsWithout")}</p>
        </article>
        <article className="wide">
          <h3>{t("tools.strategySettings")}</h3>
          <p>{t("tools.resistanceIsTheCeilingBuyersNeed")}</p>
          <div className="form">
            {field("level", t("tools.longResistance"), s.level || undefined)}
            {field("support", t("tools.shortSupport"), s.support || undefined)}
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
    r = levels(d.settings, side);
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
            {sideText(p.side)} · {p.size} {t("tools.assetAt")} {fmt(p.entry)} ·{" "}
            {p.leverage}×
          </h3>
          <b className={current < 0 ? "bad" : "ok"}>
            {fmt(current)} {pair(d.symbol).quote} ·{" "}
            {fmt((100 * current) / p.margin)}
            {t("tools.ofMargin")}
          </b>
        </section>
        <p>
          {gap <= 0
            ? t("tools.theEnteredLiquidationLevelHasBeen")
            : (p.side === "Short"
                ? t("tools.aRiseHurtsYourShortA")
                : t("tools.aDropHurtsYourLongA")) +
              t("tools.grossChange") +
              fmt(p.size * 10) +
              t("tools.usdt")}
        </p>
        <b className={gap <= d.settings.warning ? "bad" : ""}>
          {fmt(Math.max(0, gap))}
          {t("tools.toEnteredLiquidationAt")} {fmt(p.liquidation)}{" "}
          {t("tools.margin")} {fmt(p.margin)} {pair(d.symbol).quote}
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
            {description(
              side,
              d.states[side].stage,
              d.settings,
              lang,
              d.symbol,
            )}{" "}
            {t("tools.closingNowWouldRealize")} {fmt(current)}{" "}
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
                  {t("tools.newGrossPL")} {fmt(delta)} {t("tools.usdtCombined")}{" "}
                  {fmt(current + delta)} {t("tools.usdtA1AdverseMoveCosts")}{" "}
                  {fmt(amount * lev * 0.01)} {pair(d.symbol).quote}.
                </>
              )}
              <br />
              {validLiq
                ? fmt(Math.abs(limit / d.price - 1) * 100) +
                  t("tools.toNewLiquidation")
                : t("tools.newLiquidationRiskUnknownSupplyA")}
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
export function Backtest({ symbol }: { symbol: string }) {
  const { t, stamp, errorText, sideText } = useCopy();
  const [result, set] = useState<Result>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  return (
    <article>
      <h3>{t("tools.historicalTest")}</h3>
      <p>{t("tools.replayYourSavedRulesOnClosed")}</p>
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
            {t("tools.direction")}
            <select name="side">
              <option value="Long">{t("tools.long")}</option>
              <option value="Short">{t("tools.short")}</option>
            </select>
          </label>
          <label>
            {t("tools.daysRequested")}
            <select name="days">
              <option>3</option>
              <option>7</option>
              <option>14</option>
            </select>
          </label>
          <label>
            {t("tools.hoursHeld")}
            <select name="hold" defaultValue="4">
              {[1, 4, 8, 12, 24].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {field("cost", t("tools.feesSlippagePerSide"), 0.2, 0, 5)}
          <button className="primary">
            {busy ? t("tools.replaying") : t("tools.runTest")}
          </button>
        </fieldset>
      </form>
      {error && <p className="bad">{errorText(error)}</p>}
      {result && (
        <>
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
                {t("tools.profitableTrades")} {fmt(result.winRate)}
                {t("tools.compoundedReturn")} {fmt(result.total)}
                {t("tools.largestDeclineBetweenClosedTrades")}{" "}
                {fmt(result.drawdown)}%
              </div>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>{t("tools.opened")}</th>
                      <th>{t("tools.entry")}</th>
                      <th>{t("tools.exit")}</th>
                      <th>{t("tools.returnAfterCosts")}</th>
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
      <p>{t("tools.smallSamplesCanMisleadFixedLevels")}</p>
    </article>
  );
}
