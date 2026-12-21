import type { DatabaseSync } from "node:sqlite";
import {
  basic,
  horizons,
  clocks,
  outcome,
  type EventName,
  type Horizon,
} from "./lens.ts";
import { directions, type Notice, type Settings, type Side } from "./model.ts";
import { decision } from "./decisions.ts";
import type { Studies } from "./studies.ts";
import { i18n, type Language } from "./i18n.ts";
import { decimal } from "./pairs.ts";

export type Paper = {
  frame: Horizon;
  side: Side | "flat";
  time: number;
  expires: number;
  entry: number;
  target: number;
  stop: number;
  active?: number;
  end?: number;
  result?: "hit" | "miss" | "timeout" | "gap" | "cancel";
  net?: number;
  fee: number;
  strategy: string[];
  regime: string;
  score: number;
  trend: number;
  signals: string[];
};
export function book(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS releases_seen(uid INTEGER PRIMARY KEY REFERENCES users(id),version TEXT);
 CREATE TABLE IF NOT EXISTS paper(id INTEGER PRIMARY KEY,uid INTEGER,symbol TEXT,frame TEXT,side TEXT,time INTEGER,done INTEGER,data TEXT,UNIQUE(uid,symbol,frame,side,time));
 CREATE INDEX IF NOT EXISTS paper_open ON paper(uid,symbol,done);
 CREATE INDEX IF NOT EXISTS paper_recent ON paper(uid,symbol,id DESC);
 CREATE TABLE IF NOT EXISTS pulse(uid INTEGER,symbol TEXT,data TEXT,PRIMARY KEY(uid,symbol));`);
  const get = db.prepare("SELECT data FROM pulse WHERE uid=? AND symbol=?");
  const save = db.prepare("INSERT OR REPLACE INTO pulse VALUES(?,?,?)");
  const insert = db.prepare(
    "INSERT OR IGNORE INTO paper(uid,symbol,frame,side,time,done,data) VALUES(?,?,?,?,?,0,?)",
  );
  const update = db.prepare("UPDATE paper SET done=?,data=? WHERE id=?");
  const pending = db.prepare(
    "SELECT id,data FROM paper WHERE uid=? AND symbol=? AND done=0",
  );
  const recent = db.prepare(
    "SELECT data FROM paper WHERE uid=? AND symbol=? ORDER BY id DESC LIMIT 600",
  );
  const cleanup = db.prepare(
    "DELETE FROM paper WHERE uid=? AND symbol=? AND done=1 AND id < (SELECT id FROM paper WHERE uid=? AND symbol=? ORDER BY id DESC LIMIT 1 OFFSET 1499)",
  );
  const release = db.prepare("SELECT version FROM releases_seen WHERE uid=?");
  return {
    seen: (uid: number) => release.get(uid)?.version,
    dismiss: (uid: number, v: string) =>
      db
        .prepare("INSERT OR REPLACE INTO releases_seen VALUES (?,?)")
        .run(uid, v),
    recent: (uid: number, symbol: string) =>
      recent.all(uid, symbol).map((r) => JSON.parse(String(r.data)) as Paper),
    reset(uid: number, symbol: string, now: number) {
      for (const r of pending.all(uid, symbol))
        update.run(
          1,
          JSON.stringify({
            ...JSON.parse(String(r.data)),
            end: now,
            result: "cancel",
          }),
          r.id,
        );
      db.prepare("DELETE FROM pulse WHERE uid=? AND symbol=?").run(uid, symbol);
    },
    scan(
      uid: number,
      symbol: string,
      settings: Settings,
      all: Studies,
      price: number,
      now: number,
      resume: boolean,
    ) {
      const config = settings.plan ?? basic;
      const prev: Record<string, string> = JSON.parse(
        String(get.get(uid, symbol)?.data ?? "{}"),
      );
      const state: Record<string, string> = {};
      const messages: Notice[] = [];
      const p = settings.position;
      function alert(
        event: EventName,
        f: Horizon,
        detail: string,
        level: number,
      ) {
        const key = f + event;
        state[key] = detail;
        if (
          !resume ||
          !Object.keys(prev).length ||
          prev[key] === detail ||
          !config.alerts.includes(event)
        )
          return;
        const render = (lang: Language) => {
          const { t } = i18n(lang, symbol);
          return {
            title: f + " · " + t(("lens.alert." + event) as any),
            body:
              t(("lens." + detail) as any) +
              " · " +
              decimal(level) +
              " " +
              t("lens.unit") +
              " · " +
              t("lens.review"),
          };
        };
        messages.push({
          ...render("en"),
          fa: render("fa"),
          price,
          time: now,
          category: event === "risk" ? "risk" : "signal",
        });
      }
      const changed = config.frames.some(
        (f) => all[f] && prev[f] !== String(all[f]!.time),
      );
      const open = changed ? pending.all(uid, symbol) : [];
      let created = false;
      for (const f of horizons) {
        const x = all[f];
        if (!x || !config.frames.includes(f)) continue;
        state[f] = String(x.time);
        if (prev[f] && prev[f + "regime"] !== x.regime)
          alert("trend", f, x.regime, x.price);
        state[f + "regime"] = x.regime;
        if (x.shock) alert("shock", f, "shock", x.price);
        if (x.sweep) alert("trap", f, "sweep", x.price);
        const div = x.flags.find((v) => /Div|hidden/.test(v));
        if (div) alert("divergence", f, div, x.price);
        if (x.br) alert("break", f, x.br > 0 ? "Long" : "Short", x.price);
        for (const [side, z] of [
          ["Long", x.above[0]],
          ["Short", x.below[0]],
        ] as const) {
          if (z && Math.abs(price - z.value) < x.atr * 0.35) {
            alert(
              "near",
              f,
              side === "Long" ? "resistance" : "support",
              z.value,
            );
            if (p?.side === side) alert("exit", f, side, z.value);
          }
        }
        if (
          p &&
          f === "1h" &&
          ((p.side === "Long" ? 1 : -1) * (price - p.liquidation) < 2 * x.atr ||
            (config.budget && outcome(p, price, config).net <= -config.budget))
        )
          alert("risk", f, p.side, price);
        if (prev[f] === state[f]) {
          for (const e of ["entry", "watch"] as const)
            if (prev[f + e]) state[f + e] = prev[f + e];
          continue;
        }
        const busy = new Set<string>();
        for (const row of open) {
          const a = JSON.parse(String(row.data)) as Paper;
          if (a.frame !== f) continue;
          const k = a.side === "Long" ? 1 : -1;
          const b = x.bar;
          if (prev[f] && x.time - Number(prev[f]) > clocks[f]) a.result = "gap";
          else if (a.side === "flat") {
            if (x.price > a.target || x.price < a.stop) a.result = "miss";
            else if (x.time >= a.expires) a.result = "hit";
          } else if (a.active) {
            const stop = k > 0 ? b.low <= a.stop : b.high >= a.stop;
            const hit = k > 0 ? b.high >= a.target : b.low <= a.target;
            if (stop || hit || x.time >= a.expires) {
              a.result = stop ? "miss" : hit ? "hit" : "timeout";
              const fill = stop
                ? k * (b.open - a.stop) < 0
                  ? b.open
                  : a.stop
                : hit
                  ? a.target
                  : x.price;
              a.net =
                100 * k * (fill / a.entry - 1) - a.fee * (1 + fill / a.entry);
              if (stop) alert("invalid", f, a.side, a.stop);
            }
          } else if (x.time >= a.expires) a.result = "timeout";
          else if (k * (x.price - a.entry) >= 0) {
            if (k * (x.price - a.target) >= 0) a.result = "gap";
            else {
              a.active = x.time;
              a.entry = x.price;
              alert("watch", f, a.side, x.price);
            }
          }
          if (a.result) a.end = x.time;
          else busy.add(a.side);
          update.run(a.result ? 1 : 0, JSON.stringify(a), row.id);
        }
        function add(a: Paper) {
          if (busy.has(a.side)) return;
          insert.run(uid, symbol, f, a.side, a.time, JSON.stringify(a));
          created = true;
        }
        // Do not retrospectively open a paper trade partway through a candle.
        if (now - x.time > 120) continue;
        const base = {
          frame: f,
          time: x.time,
          fee: config.fee,
          regime: x.regime,
          trend: x.trend,
          signals: x.flags,
        };
        for (const side of directions) {
          const d = decision(x, all, side, config);
          if (d.ready) alert("entry", f, side, d.entry);
          else if (d.matched.length) alert("watch", f, side, d.entry);
          add({
            ...base,
            side,
            entry: d.entry,
            active: d.ready ? x.time : undefined,
            target: d.objective,
            stop: d.invalid,
            score: d.score,
            strategy: d.matched,
            expires: d.expires,
          });
        }
        if (x.above.length && x.below.length)
          add({
            ...base,
            side: "flat",
            entry: x.price,
            target: x.above[0].high,
            stop: x.below[0].low,
            score: 0,
            strategy: [],
            expires: x.time + 4 * clocks[f],
          });
      }
      if (created) cleanup.run(uid, symbol, uid, symbol);
      for (const [key, value] of Object.entries(state))
        if (value === undefined) delete state[key];
      const json = JSON.stringify(state);
      if (json !== JSON.stringify(prev)) save.run(uid, symbol, json);
      return messages;
    },
  };
}
