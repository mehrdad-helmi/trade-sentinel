import { directions, levels } from "./model.ts";
import { description } from "./locale.ts";
import { i18n } from "./i18n.ts";
import type { Database } from "./database.ts";
import type { Notice, Settings, Side } from "./model.ts";
import type { State } from "./engine.ts";
import { initialPair, validSymbol } from "./pairs.ts";

export type Workspace = {
  custom?: boolean;
  settings: Settings;
  states: Record<Side, State>;
  history: Notice[];
  asOf: number;
  price?: number;
  resetRisk?: boolean;
  lastReport: number;
};
// Older workspaces stored the event in signal history only. History is newest first.
function recoverInvalidations(work: Workspace, symbol: string) {
  for (const side of directions) {
    const state = work.states[side];
    if (state.stage !== "Invalidated" || state.invalidation) continue;
    const { t } = i18n("en", symbol);
    const title = t(side) + " · " + t("Invalidated");
    const event = work.history.find(
      (n) => n.title === title && n.time <= work.asOf && n.price > 0,
    );
    if (!event) continue;
    const { stop, level } = levels(work.settings, side);
    const sameManual =
      (!work.settings.mode || work.settings.mode === "Manual") &&
      event.body.startsWith(
        description(side, "Invalidated", work.settings, "en", symbol),
      ) &&
      (side === "Long" ? event.price < stop : event.price > stop);
    state.invalidation = {
      time: event.time,
      price: event.price,
      ...(sameManual ? { stop, level } : {}),
    };
  }
}
export function catalog(stats: Record<string, { isClosed?: boolean }>) {
  const result = new Map<string, boolean>();
  for (const [key, value] of Object.entries(stats)) {
    const match = /^([A-Z0-9_]{1,24})-(USDT|RLS|IRT)$/.exec(key.toUpperCase());
    if (!match || !value || typeof value !== "object") continue;
    const symbol = match[1] + (match[2] === "USDT" ? "USDT" : "IRT");
    if (validSymbol(symbol)) result.set(symbol, !value.isClosed);
  }
  return result;
}
export function workspaces(db: Database) {
  const monitored =
    "(u.symbol=$1 OR EXISTS(SELECT 1 FROM favorites f WHERE f.uid=u.uid AND f.symbol=u.symbol) OR u.state @> '{\"custom\":true}')";
  const add = (uid: number, symbol = initialPair) =>
    db.query(
      "INSERT INTO user_markets(uid,symbol) VALUES($1,$2) ON CONFLICT DO NOTHING",
      uid,
      symbol,
    );
  return {
    add,
    async lock(uid: number, symbol: string) {
      await add(uid, symbol);
      await db.one(
        "SELECT 1 FROM user_markets WHERE uid=$1 AND symbol=$2 FOR UPDATE",
        uid,
        symbol,
      );
    },
    async refresh(markets: Map<string, boolean>) {
      if (!markets.size) return;
      await db.transaction(async () => {
        await db.query(
          "UPDATE markets SET active=false WHERE active AND NOT(symbol=ANY($1::text[]))",
          [...markets.keys()],
        );
        await db.query(
          "INSERT INTO markets SELECT * FROM unnest($1::text[],$2::boolean[]) ON CONFLICT(symbol) DO UPDATE SET active=excluded.active WHERE markets.active<>excluded.active",
          [...markets.keys()],
          [...markets.values()],
        );
      });
    },
    list: async () =>
      (
        await db.all<{ symbol: string }>(
          'SELECT symbol FROM markets WHERE active ORDER BY symbol COLLATE "C"',
        )
      ).map((r) => r.symbol),
    monitored: async () =>
      (
        await db.all<{ symbol: string }>(
          "SELECT DISTINCT u.symbol FROM user_markets u JOIN markets USING(symbol) WHERE active AND " +
            monitored,
          initialPair,
        )
      ).map((r) => r.symbol),
    subscribers: async (symbol: string) =>
      (
        await db.all<{ uid: number }>(
          "SELECT u.uid FROM user_markets u WHERE u.symbol=$2 AND " + monitored,
          initialPair,
          symbol,
        )
      ).map((r) => r.uid),
    ids: async (symbol: string) =>
      (
        await db.all<{ uid: number }>(
          "SELECT uid FROM user_markets WHERE symbol=$1",
          symbol,
        )
      ).map((r) => r.uid),
    async read(
      uid: number,
      symbol: string,
      history = true,
    ): Promise<Workspace | undefined> {
      const row = await db.one(
        `SELECT u.state,p.data AS position,
ARRAY(SELECT price FROM price_alerts WHERE uid=$1 AND symbol=$2 ORDER BY ordinal) prices,
CASE WHEN $3 THEN ARRAY(SELECT data FROM signals WHERE uid=$1 AND symbol=$2 ORDER BY time DESC,id DESC LIMIT 100) END history
FROM user_markets u LEFT JOIN positions p USING(uid,symbol) WHERE u.uid=$1 AND u.symbol=$2`,
        uid,
        symbol,
        history,
      );
      if (!row?.state) return;
      const work: Workspace = {
        ...row.state,
        settings: {
          ...row.state.settings,
          position: row.position,
          prices: row.prices,
        },
        history: row.history ?? [],
      };
      if (history) recoverInvalidations(work, symbol);
      return work;
    },
    async save(
      uid: number,
      symbol: string,
      next: Workspace,
      settingsChanged = true,
      notices: Notice[] = [],
    ) {
      const { settings, history, ...rest } = next;
      const { position, prices, ...strategy } = settings;
      await db.transaction(async () => {
        await db.query(
          "INSERT INTO user_markets(uid,symbol,state) VALUES($1,$2,$3) ON CONFLICT(uid,symbol) DO UPDATE SET state=excluded.state",
          uid,
          symbol,
          { ...rest, settings: strategy },
        );
        if (settingsChanged) {
          if (position)
            await db.query(
              "INSERT INTO positions VALUES($1,$2,$3) ON CONFLICT(uid,symbol) DO UPDATE SET data=excluded.data",
              uid,
              symbol,
              position,
            );
          else
            await db.query(
              "DELETE FROM positions WHERE uid=$1 AND symbol=$2",
              uid,
              symbol,
            );
          await db.query(
            "DELETE FROM price_alerts WHERE uid=$1 AND symbol=$2",
            uid,
            symbol,
          );
          if (prices.length)
            await db.query(
              "INSERT INTO price_alerts SELECT $1,$2,price,ordinal FROM unnest($3::float8[]) WITH ORDINALITY AS p(price,ordinal) ON CONFLICT DO NOTHING",
              uid,
              symbol,
              prices,
            );
        }
        if (notices.length) {
          await db.query(
            "INSERT INTO signals(uid,symbol,time,data) SELECT $1,$2,(item->>'time')::integer,item FROM jsonb_array_elements($3) item",
            uid,
            symbol,
            JSON.stringify(notices),
          );
          await db.query(
            "DELETE FROM signals WHERE id IN (SELECT id FROM signals WHERE uid=$1 AND symbol=$2 ORDER BY time DESC,id DESC OFFSET 100)",
            uid,
            symbol,
          );
        }
      });
    },
  };
}
