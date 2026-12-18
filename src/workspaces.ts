import { directions, levels } from "./model.ts";
import { description } from "./locale.ts";
import { i18n } from "./i18n.ts";
import type { DatabaseSync } from "node:sqlite";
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
export function workspaces(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS markets(symbol TEXT PRIMARY KEY,active INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS user_markets(uid INTEGER REFERENCES users(id),symbol TEXT REFERENCES markets(symbol),state TEXT,PRIMARY KEY(uid,symbol));
 CREATE TABLE IF NOT EXISTS favorites(uid INTEGER REFERENCES users(id),symbol TEXT REFERENCES markets(symbol),PRIMARY KEY(uid,symbol)); CREATE TABLE IF NOT EXISTS positions(uid INTEGER,symbol TEXT,data TEXT NOT NULL,PRIMARY KEY(uid,symbol),FOREIGN KEY(uid,symbol) REFERENCES user_markets ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS price_alerts(uid INTEGER,symbol TEXT,price REAL,PRIMARY KEY(uid,symbol,price),FOREIGN KEY(uid,symbol) REFERENCES user_markets ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS signals(uid INTEGER,symbol TEXT,data TEXT NOT NULL,PRIMARY KEY(uid,symbol),FOREIGN KEY(uid,symbol) REFERENCES user_markets ON DELETE CASCADE);`);
  const register = db.prepare("INSERT OR IGNORE INTO markets VALUES (?,1)");
  register.run(initialPair);
  const add = db.prepare(
    "INSERT OR IGNORE INTO user_markets(uid,symbol) VALUES (?,?)",
  );
  const get = db.prepare(
    "SELECT u.state,p.data AS position,h.data AS history FROM user_markets u LEFT JOIN positions p USING(uid,symbol) LEFT JOIN signals h USING(uid,symbol) WHERE u.uid=? AND u.symbol=?",
  );
  const brief = db.prepare(
    "SELECT u.state,p.data AS position FROM user_markets u LEFT JOIN positions p USING(uid,symbol) WHERE u.uid=? AND u.symbol=?",
  );
  const prices = db.prepare(
    "SELECT price FROM price_alerts WHERE uid=? AND symbol=? ORDER BY rowid",
  );
  const put = db.prepare(
    "INSERT INTO user_markets VALUES(?,?,?) ON CONFLICT(uid,symbol) DO UPDATE SET state=excluded.state",
  );
  const position = db.prepare("INSERT OR REPLACE INTO positions VALUES(?,?,?)");
  const clearPosition = db.prepare(
    "DELETE FROM positions WHERE uid=? AND symbol=?",
  );
  const clearPrices = db.prepare(
    "DELETE FROM price_alerts WHERE uid=? AND symbol=?",
  );
  const alert = db.prepare("INSERT OR IGNORE INTO price_alerts VALUES(?,?,?)");
  const history = db.prepare("INSERT OR REPLACE INTO signals VALUES(?,?,?)");
  function write(
    uid: number,
    symbol: string,
    next: Workspace,
    settingsChanged: boolean,
    historyChanged: boolean,
  ) {
    const { settings, history: items, ...rest } = next;
    const { position: p, prices: levels, ...strategy } = settings;
    put.run(uid, symbol, JSON.stringify({ ...rest, settings: strategy }));
    if (settingsChanged) {
      if (p) position.run(uid, symbol, JSON.stringify(p));
      else clearPosition.run(uid, symbol);
      clearPrices.run(uid, symbol);
      for (const level of levels) alert.run(uid, symbol, level);
    }
    if (historyChanged) history.run(uid, symbol, JSON.stringify(items));
  }
  function transaction(fn: () => void) {
    db.exec("BEGIN IMMEDIATE");
    try {
      fn();
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  // Preserve the original JSON for rollback. Never import an account twice.
  transaction(() => {
    for (const row of db.prepare("SELECT id,state FROM users").all()) {
      const uid = Number(row.id);
      if (add.run(uid, initialPair).changes && row.state)
        write(uid, initialPair, JSON.parse(String(row.state)), true, true);
    }
  });
  return {
    add: (uid: number, symbol = initialPair) => add.run(uid, symbol),
    refresh(markets: Map<string, boolean>) {
      if (!markets.size) return;
      transaction(() => {
        db.exec("UPDATE markets SET active=0");
        const upsert = db.prepare(
          "INSERT INTO markets VALUES (?,?) ON CONFLICT(symbol) DO UPDATE SET active=excluded.active",
        );
        for (const [s, on] of markets) upsert.run(s, Number(on));
      });
    },
    list: () =>
      db
        .prepare("SELECT symbol FROM markets WHERE active=1 ORDER BY symbol")
        .all()
        .map((row) => String(row.symbol)),
    active: (symbol: string) =>
      !!db.prepare("SELECT active FROM markets WHERE symbol=?").get(symbol)
        ?.active,
    monitored: () =>
      db
        .prepare(
          "SELECT DISTINCT symbol FROM user_markets JOIN markets USING(symbol) WHERE active=1 AND (symbol=? OR EXISTS (SELECT 1 FROM favorites f WHERE f.uid=user_markets.uid AND f.symbol=user_markets.symbol) OR json_extract(state,'$.custom')=1)",
        )
        .all(initialPair)
        .map((row) => String(row.symbol)),
    subscribers: (symbol: string) =>
      db
        .prepare(
          "SELECT uid FROM user_markets WHERE symbol=? AND (symbol=? OR EXISTS (SELECT 1 FROM favorites f WHERE f.uid=user_markets.uid AND f.symbol=user_markets.symbol) OR json_extract(state,'$.custom')=1)",
        )
        .all(symbol, initialPair)
        .map((row) => Number(row.uid)),
    ids: (symbol: string) =>
      db
        .prepare("SELECT uid FROM user_markets WHERE symbol=?")
        .all(symbol)
        .map((row) => Number(row.uid)),
    read(uid: number, symbol: string, history = true): Workspace | undefined {
      const row = (history ? get : brief).get(uid, symbol);
      if (!row?.state) return;
      const state = JSON.parse(String(row.state));
      state.settings.position = JSON.parse(String(row.position ?? "null"));
      state.settings.prices = prices
        .all(uid, symbol)
        .map((row) => Number(row.price));
      state.history = JSON.parse(String(row.history ?? "[]"));
      if (history) recoverInvalidations(state, symbol);
      return state;
    },
    save(
      uid: number,
      symbol: string,
      next: Workspace,
      settingsChanged = true,
      historyChanged = true,
    ) {
      transaction(() =>
        write(uid, symbol, next, settingsChanged, historyChanged),
      );
    },
  };
}
