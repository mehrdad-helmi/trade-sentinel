import { DatabaseSync } from "node:sqlite";
import { it, expect } from "vitest";
import { accounts } from "../src/accounts.ts";
import { catalog, workspaces, type Workspace } from "../src/workspaces.ts";
import { archive, mergeBars } from "../src/market.ts";
import { defaults } from "../src/model.ts";
import { pair } from "../src/pairs.ts";
import { publication } from "../src/transport.ts";
import { periods, indicators, type History } from "../src/engine.ts";
import { compute } from "../src/compute.ts";

it("imports ETH once, isolating saved rules, positions, price alerts and notices by market and account", () => {
  const db = new DatabaseSync(":memory:");
  accounts(db);
  const original: Workspace = {
    settings: {
      ...defaults(2000),
      prices: [1850],
      position: {
        entry: 1800,
        margin: 300,
        size: 0.5,
        side: "Short",
        liquidation: 2250,
        leverage: 3,
      },
    },
    history: [{ time: 100, price: 1850, title: "test", body: "ETH only" }],
    states: { Long: { stage: "Watching" }, Short: { stage: "Watching" } },
    asOf: 100,
    lastReport: 99,
  };
  db.prepare("INSERT INTO users(id,state) VALUES(1,?),(2,NULL)").run(
    JSON.stringify(original),
  );
  const store = workspaces(db);
  store.refresh(
    catalog({
      "eth-usdt": {},
      "btc-rls": {},
      "1k_shib-usdt": {},
      "x-rls": { isClosed: true },
      "invalid/usdt": {},
    }),
  );
  expect(store.list()).toEqual(["1K_SHIBUSDT", "BTCIRT", "ETHUSDT"]);
  expect(pair("USDTIRT").base).toBe("USDT");
  expect(store.read(1, "ETHUSDT")).toEqual(original);
  store.add(2, "BTCIRT");
  expect(store.monitored()).toEqual(["ETHUSDT"]);
  const btc = {
    ...original,
    custom: true,
    history: [],
    settings: { ...defaults(600000), prices: [550000, 570000] },
  };
  store.save(1, "BTCIRT", btc);
  expect(store.subscribers("BTCIRT")).toEqual([1]);
  expect(store.read(2, "BTCIRT")).toBeUndefined();
  expect(store.read(2, "ETHUSDT")).toBeUndefined();
  const changed = { ...original, settings: defaults(1900) };
  store.save(1, "ETHUSDT", changed);
  const again = workspaces(db);
  expect(again.read(1, "ETHUSDT")).toEqual(changed);
  expect(again.read(1, "BTCIRT")).toEqual(btc);
  db.close();
});
const candle = (time: number, close = 5) => ({
  time,
  open: close,
  high: close + 1,
  low: close - 1,
  close,
  volume: 2,
});
it("migrates the single-market candle table and never bridges missing intervals", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE candles(frame TEXT,time INTEGER,open REAL,high REAL,low REAL,close REAL,volume REAL,PRIMARY KEY(frame,time)); INSERT INTO candles VALUES('5m',300,5,6,4,5,2)",
  );
  archive(db);
  const journal = archive(db);
  journal.record(
    { "5m": [candle(300, 10), candle(900, 12)] } as History,
    "BTCIRT",
  );
  expect(journal.tail("ETHUSDT", "5m", 1200, 5)).toEqual([candle(300)]);
  expect(journal.tail("BTCIRT", "5m", 1200, 5)).toEqual([candle(900, 12)]);
  expect(() => mergeBars([candle(300)], [candle(900)], 300)).toThrow();
  expect(mergeBars([candle(300)], [candle(300, 7), candle(600)], 300)).toEqual([
    candle(300, 7),
    candle(600),
  ]);
  db.close();
});
it("validates streamed quotes including symbols with underscores", () => {
  const channel = "public:candle-1K_SHIBUSDT-5",
    data = { t: 300, o: 5, h: 6, l: 4, c: 5, v: 2 };
  for (const raw of [data, JSON.stringify(data)])
    expect(publication({ channel, pub: { data: raw } }, 310)).toEqual({
      symbol: "1K_SHIBUSDT",
      bar: candle(300),
    });
  expect(() => publication({ channel, pub: { data } }, 900)).toThrow();
  expect(
    publication({ channel: "private", pub: { data } }, 310),
  ).toBeUndefined();
});
it("shares indicator work without mixing markets with identical timestamps", async () => {
  const cpu = compute();
  try {
    for (const [symbol, price] of [
      ["ETHUSDT", 2000],
      ["BTCUSDT", 65000],
    ] as const) {
      const bars = Object.fromEntries(
        Object.entries(periods).map(([f, step]) => [
          f,
          Array.from({ length: 360 }, (_, i) =>
            candle(i * step, price + Math.sin(i)),
          ),
        ]),
      ) as History;
      const result = await cpu.analyze({
        symbol,
        bars,
        now: 360 * 86400,
        strategies: [],
      });
      expect(result.metrics["1h"]).toEqual(indicators(bars["1h"], 3600));
    }
  } finally {
    await cpu.stop();
  }
});
it("recovers older invalidations from the correct side without guessing missing data", () => {
  const db = new DatabaseSync(":memory:");
  accounts(db);
  db.exec("INSERT INTO users(id) VALUES(1)");
  const store = workspaces(db);
  const work: Workspace = {
    settings: defaults(1500),
    states: { Long: { stage: "Invalidated" }, Short: { stage: "Invalidated" } },
    history: [
      {
        time: 7200,
        price: 1485,
        title: "Long · Invalidated",
        body: "The hourly close moved below 1490.00. The prior setup no longer applies.",
      },
    ],
    asOf: 10800,
    lastReport: 1,
  };
  store.save(1, "ETHUSDT", work);
  const states = store.read(1, "ETHUSDT")!.states;
  expect(states.Long.invalidation).toEqual({
    time: 7200,
    price: 1485,
    stop: 1490,
    level: 1500,
  });
  expect(states.Short.invalidation).toBeUndefined();
  db.close();
});
