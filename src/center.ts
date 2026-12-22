import type { Database } from "./database.ts";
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

export function center(db: Database) {
  const prefs = async (uid: number): Promise<Prefs> =>
    (await db.one("SELECT data FROM preferences WHERE uid=$1", uid))?.data ??
    standard;
  return {
    prefs,
    list: (uid: number) =>
      db.all(
        `SELECT u.symbol,f.uid IS NOT NULL AS star,m.active FROM user_markets u JOIN markets m USING(symbol) LEFT JOIN favorites f USING(uid,symbol) WHERE u.uid=$1 AND (f.uid IS NOT NULL OR u.symbol=$2 OR u.state @> '{"custom":true}')`,
        uid,
        initialPair,
      ),
    async favorite(uid: number, symbol: string, on: boolean) {
      if (on)
        await db.transaction(async () => {
          await db.query(
            "INSERT INTO user_markets(uid,symbol) VALUES($1,$2) ON CONFLICT DO NOTHING",
            uid,
            symbol,
          );
          await db.query(
            "INSERT INTO favorites VALUES($1,$2) ON CONFLICT DO NOTHING",
            uid,
            symbol,
          );
        });
      else
        await db.query(
          "DELETE FROM favorites WHERE uid=$1 AND symbol=$2",
          uid,
          symbol,
        );
    },
    async save(uid: number, v: Prefs, now: number) {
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
      await db.query(
        "INSERT INTO preferences VALUES($1,$2,$3) ON CONFLICT(uid) DO UPDATE SET data=excluded.data,last=excluded.last",
        uid,
        Object.fromEntries(
          Object.keys(standard).map((k) => [k, v[k as keyof Prefs]]),
        ),
        now,
      );
      return true;
    },
    async due(now: number) {
      const ids: number[] = [];
      for (const r of await db.all(
        "SELECT uid,data,last FROM preferences WHERE (data->>'digest')::integer>0",
      )) {
        const p: Prefs = r.data;
        if (
          now - r.last >= 60 * p.digest &&
          !quiet(p, now) &&
          (
            await db.query(
              "UPDATE preferences SET last=$1 WHERE uid=$2 AND last=$3",
              now,
              r.uid,
              r.last,
            )
          ).rowCount
        )
          ids.push(r.uid);
      }
      return ids;
    },
    record(uid: number, symbol: string, n: Notice, muted = false) {
      return db.transaction(async () => {
        await db.one("SELECT 1 FROM users WHERE id=$1 FOR UPDATE", uid);
        const kind = n.category ?? "signal",
          p = await prefs(uid);
        const row = await db.one(
          "INSERT INTO inbox(uid,symbol,kind,title,time,data) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id",
          uid,
          symbol,
          kind,
          n.title,
          n.time,
          n,
        );
        if (!row) return false;
        await db.query(
          "DELETE FROM inbox WHERE id IN (SELECT id FROM inbox WHERE uid=$1 ORDER BY id DESC OFFSET 200)",
          uid,
        );
        if (muted || (kind !== "risk" && quiet(p, n.time))) return false;
        if (
          await db.one(
            "SELECT 1 FROM inbox WHERE uid=$1 AND symbol=$2 AND kind=$3 AND title=$4 AND delivered AND time>$5 LIMIT 1",
            uid,
            symbol,
            kind,
            n.title,
            n.time - p.cooldown * 60,
          )
        )
          return false;
        await db.query("UPDATE inbox SET delivered=true WHERE id=$1", row.id);
        return true;
      });
    },
    async messages(uid: number, lang: Language): Promise<MessageRow[]> {
      return (
        await db.all(
          "SELECT * FROM inbox WHERE uid=$1 ORDER BY id DESC LIMIT 200",
          uid,
        )
      ).map((r) => ({
        ...localize(r.data, lang),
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
      return db.query(
        "UPDATE inbox SET seen=$1 WHERE uid=$2 AND (id=$3 OR $3=0)",
        seen,
        uid,
        id,
      );
    },
    saveTest(uid: number, v: Omit<Saved, "id">) {
      return db.transaction(async () => {
        await db.query(
          "INSERT INTO simulations(uid,data) VALUES($1,$2)",
          uid,
          v,
        );
        await db.query(
          "DELETE FROM simulations WHERE id IN (SELECT id FROM simulations WHERE uid=$1 ORDER BY id DESC OFFSET 30)",
          uid,
        );
      });
    },
    async saved(uid: number): Promise<Saved[]> {
      return (
        await db.all(
          "SELECT * FROM simulations WHERE uid=$1 ORDER BY id DESC",
          uid,
        )
      ).map((r) => ({ ...r.data, id: r.id }));
    },
    remove(uid: number, id: number) {
      return db.query(
        "DELETE FROM simulations WHERE uid=$1 AND id=$2",
        uid,
        id,
      );
    },
  };
}
