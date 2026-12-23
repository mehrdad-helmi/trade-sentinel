import { periods, type History, type Frame, type Bar } from "./engine.ts";
import { frames, fetchBars, mergeBars, type archive } from "./market.ts";
import { stream } from "./transport.ts";

export function feed(journal: ReturnType<typeof archive>) {
  const cache = new Map<string, Partial<History>>();
  const quotes = new Map<string, { bar: Bar; at: number }>();
  const live = stream((symbol, bar) => {
    quotes.set(symbol, { bar, at: Date.now() });
  });
  function watch(symbols: string[]) {
    live.watch(symbols);
    for (const key of cache.keys())
      if (!symbols.includes(key)) {
        cache.delete(key);
        quotes.delete(key);
      }
  }
  async function collect(symbol: string, now: number) {
    const rows = cache.get(symbol) ?? {};
    cache.set(symbol, rows);
    const fresh = quotes.get(symbol);
    const quote =
      fresh &&
      Date.now() - fresh.at < 25000 &&
      fresh.bar.time <= now + 5 &&
      fresh.bar.time + 300 > now
        ? fresh.bar
        : undefined;
    const closed = {} as History,
      forming: Partial<Record<Frame, Bar>> = {};
    let problem: unknown,
      failedFrame: Frame | "" = "",
      restAt = 0;
    for (const f of frames) {
      const step = periods[f];
      try {
        let prior = rows[f] ?? (await journal.tail(symbol, f, now + 1, 360));
        const last = prior.at(-1);
        // Only trust a streaming quote inside a known current bar. Reconcile
        // the preceding bar with REST before advancing across any boundary.
        if (
          f === "5m" &&
          quote &&
          last?.time === quote.time &&
          last.time + step > now
        )
          prior = prior.slice(0, -1).concat(quote);
        else if (!last || last.time + step <= now || f === "5m") {
          const count =
            last && prior.length >= 215
              ? Math.min(
                  360,
                  Math.max(3, Math.floor((now - last.time) / step) + 3),
                )
              : 360;
          const fresh = await fetchBars(
            f,
            now,
            count,
            symbol,
            count === 360 ? 215 : 1,
          );
          if (f === "5m") restAt = Date.now();
          prior = count === 360 ? fresh : mergeBars(prior, fresh, step);
        }
        rows[f] = prior;
        const done = prior.filter((b) => b.time + step <= now);
        if (done.length < 214 || done.at(-1)!.time + 2 * step <= now)
          throw Error("Stale history");
        closed[f] = done;
        const partial = prior.at(-1)!;
        if (partial.time + step > now) forming[f] = partial;
      } catch (e) {
        delete rows[f];
        failedFrame = f;
        problem = e;
      }
    }
    const price = quote?.close ?? rows["5m"]?.at(-1)?.close;
    const health = {
      frame: failedFrame,
      source: quote
        ? ("Live" as const)
        : price
          ? ("REST" as const)
          : ("Unavailable" as const),
      priceAt: quote ? fresh!.at : restAt,
      quoteAt: fresh?.at ?? 0,
      restAt,
    };
    if (problem || !price)
      return { health, problem: problem ?? Error("No price"), price };
    for (const f of frames) {
      const begin = closed[f].at(-1)!.time + periods[f];
      const part = rows["5m"]!.filter((b) => b.time >= begin);
      if (part.length && part[0].time === begin)
        forming[f] = {
          time: begin,
          open: part[0].open,
          close: price,
          high: Math.max(...part.map((b) => b.high)),
          low: Math.min(...part.map((b) => b.low)),
          volume: part.reduce((v, b) => v + b.volume, 0),
        };
    }
    return { health, bars: closed, forming, price };
  }
  return { collect, watch, stop: live.stop };
}
