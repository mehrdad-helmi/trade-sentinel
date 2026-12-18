import type { DatabaseSync } from "node:sqlite";
import {
  standard,
  quiet,
  type Prefs,
  type MessageRow,
  type Saved,
} from "./portfolio.ts";
import { modes, type Notice } from "./model.ts";
import { localize } from "./locale.ts";
import type { Language } from "./i18n.ts";
import { initialPair } from "./pairs.ts";

export function center(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS preferences(uid INTEGER PRIMARY KEY REFERENCES users(id),data TEXT,last INTEGER);
 CREATE TABLE IF NOT EXISTS inbox(id INTEGER PRIMARY KEY AUTOINCREMENT,uid INTEGER REFERENCES users(id),symbol TEXT,kind TEXT,title TEXT,time INTEGER,data TEXT,seen INTEGER DEFAULT 0, delivered INTEGER DEFAULT 0, UNIQUE(uid,symbol,kind,title,time));
 CREATE INDEX IF NOT EXISTS inbox_user ON inbox(uid,id DESC);
 CREATE TABLE IF NOT EXISTS simulations(id INTEGER PRIMARY KEY AUTOINCREMENT,uid INTEGER REFERENCES users(id),data TEXT);`);
  const prefs = (uid: number): Prefs =>
    JSON.parse(
      String(
        db.prepare("SELECT data FROM preferences WHERE uid=?").get(uid)?.data ??
          "null",
      ),
    ) ?? standard;
  const list = (uid: number) =>
    db
      .prepare(
        "SELECT u.symbol,f.uid IS NOT NULL AS star,m.active FROM user_markets u JOIN markets m USING(symbol) LEFT JOIN favorites f USING(uid,symbol) WHERE u.uid=? AND (f.uid IS NOT NULL OR u.symbol=? OR json_extract(u.state,'$.custom')=1)",
      )
      .all(uid, initialPair);
  return {
    prefs,
    list,
    favorite(uid: number, symbol: string, on: boolean) {
      if (on) {
        db.prepare(
          "INSERT OR IGNORE INTO user_markets(uid,symbol) VALUES(?,?)",
        ).run(uid, symbol);
        db.prepare("INSERT OR IGNORE INTO favorites VALUES(?,?)").run(
          uid,
          symbol,
        );
      } else
        db.prepare("DELETE FROM favorites WHERE uid=? AND symbol=?").run(
          uid,
          symbol,
        );
    },
    save(uid: number, v: Prefs, now: number) {
      if (
        !v ||
        !modes.includes(v.mode) ||
        ![
          v.volume,
          v.body,
          v.hours,
          v.cooldown,
          v.quietStart,
          v.quietEnd,
          v.digest,
        ].every(Number.isFinite) ||
        v.volume < 0.1 ||
        v.volume > 20 ||
        v.body < 0 ||
        v.body > 100 ||
        v.hours < 1 ||
        v.hours > 48 ||
        v.cooldown < 0 ||
        v.cooldown > 1440 ||
        ![v.quietStart, v.quietEnd].every(
          (x) => Number.isInteger(x) && x >= 0 && x <= 23,
        ) ||
        ![0, 60, 240, 1440].includes(v.digest)
      )
        return false;
      db.prepare("INSERT OR REPLACE INTO preferences VALUES(?,?,?)").run(
        uid,
        JSON.stringify(
          Object.fromEntries(
            Object.keys(standard).map((k) => [k, v[k as keyof Prefs]]),
          ),
        ),
        now,
      );
      return true;
    },
    due(now: number) {
      const ids: number[] = [];
      for (const r of db
        .prepare(
          "SELECT uid,data,last FROM preferences WHERE json_extract(data,'$.digest')>0",
        )
        .all()) {
        const p: Prefs = JSON.parse(String(r.data));
        if (now - Number(r.last) >= 60 * p.digest && !quiet(p, now)) {
          ids.push(Number(r.uid));
          db.prepare("UPDATE preferences SET last=? WHERE uid=?").run(
            now,
            r.uid,
          );
        }
      }
      return ids;
    },
    record(uid: number, symbol: string, n: Notice, muted = false) {
      const kind = n.category ?? "signal",
        p = prefs(uid);
      const row = db
        .prepare(
          "INSERT OR IGNORE INTO inbox(uid,symbol,kind,title,time,data) VALUES(?,?,?,?,?,?)",
        )
        .run(uid, symbol, kind, n.title, n.time, JSON.stringify(n));
      if (!row.changes) return false;
      db.prepare(
        "DELETE FROM inbox WHERE uid=? AND id IN (SELECT id FROM inbox WHERE uid=? ORDER BY id DESC LIMIT -1 OFFSET 200)",
      ).run(uid, uid);
      if (muted || (kind !== "risk" && quiet(p, n.time))) return false;
      if (
        db
          .prepare(
            "SELECT 1 FROM inbox WHERE uid=? AND symbol=? AND kind=? AND title=? AND delivered=1 AND time>?",
          )
          .get(uid, symbol, kind, n.title, n.time - p.cooldown * 60)
      )
        return false;
      db.prepare("UPDATE inbox SET delivered=1 WHERE id=?").run(
        row.lastInsertRowid,
      );
      return true;
    },
    messages(uid: number, lang: Language): MessageRow[] {
      return db
        .prepare("SELECT * FROM inbox WHERE uid=? ORDER BY id DESC LIMIT 200")
        .all(uid)
        .map((r) => ({
          ...localize(JSON.parse(String(r.data)), lang),
          id: Number(r.id),
          symbol: String(r.symbol),
          category: r.kind as Notice["category"],
          read: !!r.seen,
          severity:
            r.kind === "risk"
              ? "critical"
              : r.kind === "report"
                ? "info"
                : "important",
        }));
    },
    read(uid: number, id: number, seen: boolean) {
      db.prepare("UPDATE inbox SET seen=? WHERE uid=? AND (id=? OR ?=0)").run(
        Number(seen),
        uid,
        id,
        id,
      );
    },
    saveTest(uid: number, v: Omit<Saved, "id">) {
      db.prepare("INSERT INTO simulations(uid,data) VALUES(?,?)").run(
        uid,
        JSON.stringify(v),
      );
      db.prepare(
        "DELETE FROM simulations WHERE uid=? AND id IN (SELECT id FROM simulations WHERE uid=? ORDER BY id DESC LIMIT -1 OFFSET 30)",
      ).run(uid, uid);
    },
    saved(uid: number): Saved[] {
      return db
        .prepare("SELECT * FROM simulations WHERE uid=? ORDER BY id DESC")
        .all(uid)
        .map((r) => ({ ...JSON.parse(String(r.data)), id: Number(r.id) }));
    },
    remove(uid: number, id: number) {
      db.prepare("DELETE FROM simulations WHERE uid=? AND id=?").run(uid, id);
    },
  };
}
