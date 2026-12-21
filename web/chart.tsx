import { EMA, RSI, MACD, BollingerBands } from "technicalindicators";
import { type Dashboard } from "../src/model";
import { pivots, type Horizon } from "../src/lens";
import {
  createSeriesMarkers,
  LineSeries,
  type SeriesMarker,
} from "lightweight-charts";
import { loadPersianFont, persianFamily } from "./persianFont";
import { initialRange, tehranOffset } from "./chartRange";
import { precision, decimal } from "../src/pairs";
import { useCopy, useDark } from "./account";
import { useEffect, useRef, useState } from "react";
import type { Bar } from "../src/engine";
import {
  CandlestickSeries,
  HistogramSeries,
  createChart,
  LineStyle,
  type UTCTimestamp,
} from "lightweight-charts";
export default function Chart({
  bars,
  level,
  base,
  data: d,
  frame,
  technical,
}: {
  data: Dashboard;
  frame: Horizon;
  technical: boolean;
  base: string;
  bars: Bar[];
  level: number;
}) {
  const layers = [
    "levels",
    "trade",
    "overlays",
    "fib",
    "markers",
    "volume",
    "osc",
  ] as const;
  const [shown, toggle] = useState<string[]>(["volume"]);
  const x = d.studies?.[frame],
    position = d.settings.position;
  const [hover, setHover] = useState<Bar>();
  const current = hover ?? bars.at(-1)!;
  const { lang, t } = useCopy();
  const dark = useDark();
  const ref = useRef<HTMLDivElement>(null);
  const render = useRef<(bars: Bar[]) => void>(() => {});
  useEffect(() => {
    const chart = createChart(ref.current!, {
      autoSize: true,
      layout: {
        background: { color: dark ? "#172136" : "#ffffff" },
        textColor: dark ? "#bdc9df" : "#67728a",
        fontSize: 11,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: dark ? "#2d3952" : "#eff1f6" },
      },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: { top: 0.09, bottom: 0.23 },
      },
      timeScale: {
        borderVisible: true,
        borderColor: dark ? "#2d3952" : "#eff1f6",
        timeVisible: true,
        rightOffset: 5,
        minimumHeight: 28,
      },
    });
    let disposed = false;
    if (lang === "fa") {
      void loadPersianFont().then((loaded) => {
        if (!disposed)
          chart.applyOptions({
            layout: {
              fontFamily: loaded
                ? `"${persianFamily}", Tahoma, sans-serif`
                : '"Vazirmatn Variable", Tahoma, sans-serif',
            },
          });
      });
    }
    const up = "#07967d",
      down = "#e55565";
    const candles = chart.addSeries(CandlestickSeries, {
      priceFormat: {
        type: "price",
        precision: precision(level),
        minMove: 10 ** -precision(level),
      },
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
    vol.applyOptions({ visible: shown.includes("volume") });
    function line(price: number | undefined, title: string, color: string) {
      if (price && price > 0)
        candles.createPriceLine({
          price,
          title,
          color,
          lineStyle: LineStyle.Dotted,
          lineWidth: 1,
          axisLabelVisible: true,
        });
    }
    if (shown.includes("levels") && x) {
      for (const [i, z] of x.above.entries())
        line(z.value, "R" + (i + 1), down);
      for (const [i, z] of x.below.entries()) line(z.value, "S" + (i + 1), up);
    }
    if (shown.includes("fib") && x)
      for (const [key, v] of Object.entries(x.stats))
        if (key.startsWith("Fib ")) line(v ?? undefined, key, "#bc8b33");
    if (shown.includes("trade") && !technical && position) {
      line(position.entry, t("tools.entryPrice"), "#7088ea");
      line(position.liquidation, t("tools.exchangeLiquidationPrice"), down);
    }
    const closed = bars.filter((b) => x && b.time <= x.bar.time);
    const values = closed.map((b) => b.close);
    function plot(label: string, nums: number[], color: string, pane = 0) {
      const points = nums
        .map((value, i) => ({
          value,
          time: (closed[closed.length - nums.length + i].time +
            tehranOffset) as UTCTimestamp,
        }))
        .filter((v) => Number.isFinite(v.value));
      if (points.length)
        chart
          .addSeries(
            LineSeries,
            {
              color,
              lineWidth: 1,
              title: label,
              lastValueVisible: false,
              priceLineVisible: false,
              crosshairMarkerVisible: false,
            },
            pane,
          )
          .setData(points);
    }
    if (shown.includes("overlays") && values.length) {
      for (const [i, period] of [20, 50, 200].entries())
        plot(
          "EMA" + period,
          EMA.calculate({ period, values }),
          ["#d69d33", "#589ded", "#b078e3"][i],
        );
      const band = BollingerBands.calculate({ values, period: 20, stdDev: 2 });
      plot(
        "BB",
        band.map((b) => b.upper),
        "#799abb",
      );
      plot(
        "BB",
        band.map((b) => b.lower),
        "#799abb",
      );
      let volume = 0,
        sum = 0;
      plot(
        "VWAP",
        closed.map((b, i) => {
          if (
            i &&
            Math.floor((b.time + 12600) / 86400) !==
              Math.floor((closed[i - 1].time + 12600) / 86400) &&
            frame !== "1w" &&
            frame !== "1d"
          )
            volume = sum = 0;
          sum += (b.volume * (b.high + b.low + b.close)) / 3;
          volume += b.volume;
          return sum / volume;
        }),
        "#d86b9c",
      );
    }
    if (shown.includes("osc") && x) {
      plot("RSI", RSI.calculate({ values, period: 14 }), "#9167e9", 1);
      const macd = MACD.calculate({
        values,
        fastPeriod: 12,
        slowPeriod: 26,
        signalPeriod: 9,
        SimpleMAOscillator: false,
        SimpleMASignal: false,
      });
      plot(
        "MACD",
        macd.map((m) => m.MACD!),
        "#5ab0ee",
        2,
      );
      plot(
        "Signal",
        macd.map((m) => m.signal!),
        "#d69d33",
        2,
      );
    }
    let index = new Map<number, Bar>();
    chart.subscribeCrosshairMove((event) =>
      setHover(index.get(Number(event.time))),
    );
    render.current = (bars) => {
      index = new Map(bars.map((b) => [b.time + tehranOffset, b]));
      const data = bars.map((b) => ({
        ...b,
        time: (b.time + tehranOffset) as UTCTimestamp,
      }));
      candles.setData(data);
      vol.setData(
        data.map((b) => ({
          time: b.time,
          value: b.volume,
          color: b.close >= b.open ? up + "55" : down + "55",
        })),
      );
    };
    render.current(bars);
    if (shown.includes("markers") && x) {
      const marks: SeriesMarker<UTCTimestamp>[] = [];
      function mark(i: number, text: string, bull: boolean) {
        if (!closed[i]) return;
        marks.push({
          time: (closed[i].time + tehranOffset) as UTCTimestamp,
          position: bull ? "belowBar" : "aboveBar",
          color: bull ? up : down,
          shape: bull ? "arrowUp" : "arrowDown",
          text,
        });
      }
      const { hi, lo } = pivots(closed);
      for (const [idx, bull] of [
        [hi, false],
        [lo, true],
      ] as const) {
        for (const j of idx.slice(-8)) {
          const level = bull ? closed[j].low : closed[j].high;
          const i = closed.findIndex(
            (v, i) => i > j + 2 && (bull ? v.close < level : v.close > level),
          );
          if (i < 0) continue;
          mark(i, t("Breakout"), !bull);
          const touch = closed.findIndex(
            (v, k) => k > i && k <= i + 8 && v.high >= level && v.low <= level,
          );
          if (touch > 0) mark(touch, t("Retest"), !bull);
        }
      }
      if (x.flags.some((v) => /Div|hidden/.test(v)))
        mark(
          closed.length - 1,
          t("lens.divergence"),
          x.flags.some((v) => /bullDiv|hiddenBull/.test(v)),
        );
      createSeriesMarkers(
        candles,
        marks.sort((a, b) => a.time - b.time),
      );
    }
    candles.createPriceLine({
      price: level,
      color: dark ? "#907af2" : "#6550dd",
      lineStyle: LineStyle.Dashed,
      lineWidth: 2,
      title: t("chart.level") + " · 1h",
    });
    chart.timeScale().setVisibleLogicalRange(initialRange(bars));
    return () => {
      disposed = true;
      chart.remove();
    };
  }, [
    level,
    lang,
    dark,
    shown,
    x?.time,
    technical,
    position?.entry,
    position?.liquidation,
  ]);
  useEffect(() => render.current(bars), [bars]);
  return (
    <>
      <div className="ohlc">
        {(
          [
            ["open", "chart.o"],
            ["high", "chart.h"],
            ["low", "chart.l"],
            ["close", "chart.c"],
          ] as const
        ).map(([field, label]) => (
          <span key={field}>
            {t(label)} <bdi dir="ltr">{decimal(current[field])}</bdi>
          </span>
        ))}
        <span>
          {t("chart.vol")}{" "}
          <bdi dir="ltr">
            {current.volume.toFixed(4)} {base}
          </bdi>
        </span>
      </div>
      <details className="chart-options">
        <summary>{t("lens.layers")}</summary>
        <div className="tags">
          {layers
            .filter((key) => key !== "trade" || (!technical && position))
            .map((key) => (
              <button
                key={key}
                aria-pressed={shown.includes(key)}
                className={shown.includes(key) ? "selected" : ""}
                onClick={() =>
                  toggle(
                    shown.includes(key)
                      ? shown.filter((v) => v !== key)
                      : [...shown, key],
                  )
                }
              >
                {t(("lens." + key) as import("../src/i18n").Message)}
              </button>
            ))}
        </div>
      </details>
      <div
        dir="ltr"
        className="plot"
        style={shown.includes("osc") ? { height: 540 } : undefined}
        ref={ref}
      />
    </>
  );
}
