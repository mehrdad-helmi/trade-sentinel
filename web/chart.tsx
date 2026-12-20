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
}: {
  base: string;
  bars: Bar[];
  level: number;
}) {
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
    candles.createPriceLine({
      price: level,
      color: dark ? "#907af2" : "#6550dd",
      lineStyle: LineStyle.Dashed,
      lineWidth: 2,
      title: t("chart.level"),
    });
    chart.timeScale().setVisibleLogicalRange(initialRange(bars));
    return () => {
      disposed = true;
      chart.remove();
    };
  }, [level, lang, dark]);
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
      <div dir="ltr" className="plot" ref={ref} />
    </>
  );
}
