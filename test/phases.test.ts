import { testDatabase } from "./database.ts";
import { expect, it } from "vitest";
import { accounts } from "../src/accounts.ts";
import { center } from "../src/center.ts";
import { workspaces } from "../src/workspaces.ts";
import { portfolio, standard, quiet, type Row } from "../src/portfolio.ts";
import { defaults, strategy, validate, type Notice } from "../src/model.ts";
import { simulateExit, replay, type History, type Bar } from "../src/engine.ts";

async function fixture() {
  const db = await testDatabase();
  accounts(db);
  await db.query("INSERT INTO users(id) VALUES(1),(2)");
  await db.query(
    "INSERT INTO user_markets(uid,symbol) VALUES(1,'ETHUSDT'),(2,'ETHUSDT')",
  );
  const store = workspaces(db),
    hub = center(db);
  await store.refresh(
    new Map([
      ["ETHUSDT", true],
      ["BTCUSDT", true],
    ]),
  );
  return { db, store, hub };
}
it("persists favorites per account and leaves configured positions alone on removal", async () => {
  const { hub, store, db } = await fixture();
  await hub.favorite(1, "BTCUSDT", true);
  await hub.favorite(1, "BTCUSDT", true);
  expect(await store.subscribers("BTCUSDT")).toEqual([1]);
  expect(await hub.list(2)).toHaveLength(1);
  expect(await center(db).list(1)).toHaveLength(2);
  await hub.favorite(1, "BTCUSDT", false);
  expect(await store.subscribers("BTCUSDT")).toEqual([]);
  await store.save(1, "BTCUSDT", {
    custom: true,
    asOf: 10,
    history: [],
    settings: {
      ...defaults(200),
      position: {
        side: "Short",
        entry: 170,
        liquidation: 210,
        size: 1,
        leverage: 3,
        margin: 55,
      },
    },
    lastReport: 10,
    states: { Long: { stage: "Watching" }, Short: { stage: "Watching" } },
  });
  await hub.favorite(1, "BTCUSDT", true);
  await hub.favorite(1, "BTCUSDT", false);
  expect(await store.subscribers("BTCUSDT")).toEqual([1]);
  expect((await store.read(1, "BTCUSDT"))?.settings.position?.side).toBe(
    "Short",
  );
});
it("separates currencies, ranks by liquidation distance and counts unavailable positions without estimating them", () => {
  const row: Row = {
    symbol: "ETHUSDT",
    position: {
      side: "Long",
      entry: 100,
      liquidation: 70,
      margin: 50,
      size: 2,
      leverage: 4,
    },
    price: 110,
    series: [],
    warning: 5,
    star: true,
    active: true,
    asOf: 1,
    prices: [],
  };
  const p = portfolio([
    row,
    { ...row, price: undefined, symbol: "ETHIRT" },
    {
      ...row,
      symbol: "BTCUSDT",
      position: { ...row.position!, side: "Short", liquidation: 111, size: 1 },
    },
  ]);
  expect(p.positions.map((r) => r.symbol)).toEqual([
    "BTCUSDT",
    "ETHUSDT",
    "ETHIRT",
  ]);
  expect(p.totals).toEqual([
    ["USDT", { profit: 10, count: 2, margin: 100, missing: 0 }],
    ["IRT", { profit: 0, count: 1, margin: 50, missing: 1 }],
  ]);
});
it("respects Tehran overnight quiet hours, deduplication, cooldown, muting, ownership and report scheduling", async () => {
  const { hub, db } = await fixture(),
    prefs = { ...standard, quietStart: 22, quietEnd: 6, digest: 60 };
  const time = 20 * 3600;
  expect(await hub.save(1, prefs, 0)).toBe(true);
  expect(await hub.save(2, { ...prefs, quietStart: 24 }, 0)).toBe(false);
  expect(quiet(prefs, time)).toBe(true);
  expect(await hub.due(time)).toEqual([]);
  expect(await hub.due(time + 8 * 3600)).toEqual([1]);
  expect(await hub.due(time + 8 * 3600 + 5)).toEqual([]);
  const n: Notice = {
    time,
    price: 100,
    title: "Cross",
    body: "test",
    category: "price",
  };
  expect(await hub.record(1, "BTCUSDT", n)).toBe(false);
  expect(await hub.record(1, "BTCUSDT", n)).toBe(false);
  expect(await hub.messages(1, "en")).toHaveLength(1);
  const risk: Notice = { ...n, category: "risk" };
  expect(await hub.record(1, "BTCUSDT", risk)).toBe(true);
  expect(await hub.record(1, "BTCUSDT", { ...risk, time: time + 10 })).toBe(
    false,
  );
  expect(await hub.record(1, "BTCUSDT", { ...risk, time: time + 301 })).toBe(
    true,
  );
  expect(await hub.record(1, "ETHUSDT", risk, true)).toBe(false);
  const id = (await hub.messages(1, "en"))[0].id;
  await hub.read(2, id, true);
  expect((await hub.messages(1, "en"))[0].read).toBe(false);
  await hub.read(1, id, true);
  expect((await hub.messages(1, "en"))[0].read).toBe(true);
  expect(await hub.messages(2, "en")).toEqual([]);
});
const bar = (time: number): Bar => ({
  open: 100,
  high: 101,
  low: 99,
  close: 100,
  volume: 10,
  time,
});
it("uses prior levels only, locks them through retest, and respects liquidity filters", () => {
  const hourly = Array.from({ length: 61 }, (_, i) => bar(i * 3600));
  const opts = { ...defaults(300), mode: "Adaptive" as const };
  hourly[60] = { ...hourly[60], high: 106, close: 105, volume: 40 };
  const h = { "1h": hourly, "15m": [] } as unknown as History;
  const run = (liquidity: number) =>
    replay(h, 61 * 3600, 300, undefined, 0, "Long", { ...opts, liquidity });
  expect(run(0).state.locked).toMatchObject({
    level: 101,
    support: 99,
    band: 0.5,
  });
  expect(run(2000).state.stage).toBe("Watching");
  expect(strategy({ ...opts, mode: "Hybrid" }, hourly).level).toBe(300);
  expect(() => validate({ ...opts, liquidity: -1 })).toThrow();
});
it("handles opening gaps, ambiguous exits, short targets and incomplete holds conservatively", () => {
  const sim = { stop: 2, target: 3, split: false };
  const both = { ...bar(0), high: 104, low: 95 };
  expect(simulateExit([both], 1, 100, "Long", sim)?.exit).toBe(98);
  expect(simulateExit([both], 1, 100, "Short", sim)?.exit).toBe(102);
  expect(simulateExit([{ ...both, open: 96 }], 1, 100, "Long", sim)?.exit).toBe(
    96,
  );
  expect(
    simulateExit([{ ...both, high: 101 }], 1, 100, "Short", sim)?.exit,
  ).toBe(97);
  expect(simulateExit([bar(0)], 2, 100, "Long", sim)).toBeUndefined();
});
