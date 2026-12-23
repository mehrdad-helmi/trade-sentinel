import type { Database } from "../database.ts";
import type { EventData, Packet, Reading, Market } from "./contract.ts";
import {
  delivery,
  evaluate,
  initialState,
  type HealthState,
} from "./conditions.ts";
import { resources } from "./resources.ts";

export async function enqueue(db: Database, event: EventData) {
  await db.query("INSERT INTO diagnostic_queue(payload) VALUES($1)", event);
}
export async function changeHealth(
  db: Database,
  apply: (s: HealthState) => EventData[],
) {
  await db.transaction(async () => {
    await db.query(
      "INSERT INTO diagnostic_state(state) VALUES($1) ON CONFLICT DO NOTHING",
      initialState(),
    );
    const row = await db.one<{ state: HealthState }>(
      "SELECT state FROM diagnostic_state WHERE singleton FOR UPDATE",
    );
    const state = row!.state;
    for (const event of apply(state)) await enqueue(db, event);
    await db.query(
      "UPDATE diagnostic_state SET enabled=true,state=$1 WHERE singleton",
      state,
    );
  });
}
export async function presence(db: Database, uid: number) {
  await db.query(
    `WITH changed AS (
 INSERT INTO user_presence VALUES($1,now()) ON CONFLICT(uid) DO UPDATE SET last_active=now()
 WHERE user_presence.last_active < now()-interval '30 seconds'
 OR (user_presence.last_active AT TIME ZONE 'Asia/Tehran')::date<>(now() AT TIME ZONE 'Asia/Tehran')::date RETURNING uid)
 INSERT INTO diagnostic_queue(payload) SELECT jsonb_build_object('type','activity','uid',uid) FROM changed`,
    uid,
  );
}
export async function deliverBatch(
  db: Database,
  url: string,
  token: string,
  sample?: Reading,
) {
  const rows = await db.all<{
    id: string;
    seq: string;
    at: number;
    data: EventData;
  }>(
    `SELECT id, seq::text, floor(extract(epoch from recorded)*1000)::float8 at,payload data FROM diagnostic_queue ORDER BY seq LIMIT 101`,
  );
  if (!rows.length && !sample) return false;
  const batch: Packet = {
    version: 1,
    source: process.env.PUBLIC_ORIGIN || "local",
    events: rows.slice(0, 100),
    sample,
    more: rows.length > 100,
  };
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + token,
    },
    body: JSON.stringify(batch),
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
  if (res.status !== 204) throw Error("Houston did not acknowledge batch");
  if (batch.events.length)
    await db.query(
      "DELETE FROM diagnostic_queue WHERE id=ANY($1::uuid[])",
      batch.events.map((e) => e.id),
    );
  return batch.more;
}
// Only the aggregate counts and resource readings may leave staging.
export async function publishStaging(
  url: string,
  token: string,
  { at, metrics }: Reading,
) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + token,
    },
    body: JSON.stringify({ at, metrics }),
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
  if (res.status !== 204) throw Error("Staging sample rejected");
}
export function publisher(db: Database) {
  const staging =
    process.env.PUBLIC_ORIGIN === "https://staging.chita.pro" ||
    !!process.env.HOUSTON_STAGING_URL;
  const url = staging
      ? process.env.HOUSTON_STAGING_URL
      : process.env.HOUSTON_INGEST,
    token = staging
      ? process.env.HOUSTON_STAGING_TOKEN
      : process.env.HOUSTON_INGEST_TOKEN;
  if (url && (!token || token.length < 32 || !/^https?:\/\//.test(url)))
    throw Error("Missing Houston service credential");
  const market = new Map<string, Market>();
  const awaiting = new Map<string, number>();
  const resource = resources();
  let timer: NodeJS.Timeout | undefined,
    sending = false,
    sampling = false,
    latest: Reading | undefined,
    dbSize = 0,
    checked = 0,
    acknowledged: number | null = null;
  function phase(
    symbol: string,
    stage: Market["stage"],
    updates: Partial<Market> = {},
  ) {
    if (!url) return;
    const prior = market.get(symbol) ?? {
      symbol,
      priceAt: 0,
      analysisAt: 0,
      quoteAt: 0,
      restAt: 0,
      source: "Unavailable",
      frame: "",
      fresh: false,
      running: false,
    };
    if (stage === "Starting") awaiting.set(symbol, Date.now());
    else awaiting.delete(symbol);
    const previous = market.get(symbol)?.stage;
    const failure =
      stage !== "Offline"
        ? undefined
        : previous === "History" ||
            previous === "Analysis" ||
            previous === "Saving"
          ? previous
          : "Feed";
    const next: Market = { ...prior, stage, ...updates, failure };
    next.priceAt = Math.max(next.priceAt, prior.priceAt);
    next.restAt = Math.max(next.restAt, prior.restAt);
    next.quoteAt = Math.max(next.quoteAt, prior.quoteAt);
    market.set(symbol, next);
  }
  function status(symbols: string[], at: number) {
    const tracked = new Set(symbols);
    for (const key of market.keys())
      if (!tracked.has(key)) {
        market.delete(key);
        awaiting.delete(key);
      }
    return symbols.map((symbol) => {
      if (!market.has(symbol)) phase(symbol, "Starting");
      if (at - (awaiting.get(symbol) ?? at) >= 45000) phase(symbol, "Offline");
      const m = market.get(symbol)!;
      return {
        ...m,
        fresh: m.source !== "Unavailable" && at - m.priceAt < 45000,
        running:
          !["Starting", "History", "Offline"].includes(m.stage) &&
          at - m.analysisAt < 45000,
      };
    });
  }
  async function drain() {
    if (!url || !token || sending) return;
    sending = true;
    try {
      for (let i = 0; i < 10; i++) {
        const snapshot = latest;
        const more = await deliverBatch(db, url, token, snapshot);
        acknowledged = Date.now();
        if (snapshot === latest) latest = undefined;
        if (!more) break;
      }
    } catch {
      console.warn("Houston unavailable. Diagnostic events retained.");
    } finally {
      sending = false;
    }
  }
  function outcome(uid: number, result: "Accepted" | "Failed" | "Skipped") {
    if (!url || staging) return;
    void changeHealth(db, (state) => {
      const incident = delivery(state, Date.now(), result);
      const event: EventData = { type: "send", uid, result };
      return incident ? [event, incident] : [event];
    }).catch(() => console.warn("Failed to record delivery status"));
  }
  function start(
    source: () => Promise<{
      symbols: string[];
      online: number[];
      metrics: Pick<
        Reading["metrics"],
        | "calls"
        | "limited"
        | "mb"
        | "stream"
        | "analysisMs"
        | "gaps"
        | "failed"
        | "polling"
      >;
    }>,
  ) {
    if (!url) return;
    async function sample() {
      if (sampling) return;
      sampling = true;
      try {
        const { symbols, online, metrics } = await source();
        const at = Date.now(),
          markets = status(symbols, at);
        if (at - checked >= 60000) {
          dbSize =
            Number(
              (await db.one(
                "SELECT pg_database_size(current_database()) bytes",
              ))!.bytes,
            ) / 1048576;
          checked = at;
        }
        const backlog = staging
          ? { n: 0, size: 0, oldest: null }
          : await db.one<{
              n: number;
              size: number;
              oldest: Date | null;
            }>(
              "SELECT count(*)::int n,pg_total_relation_size('diagnostic_queue')::float8 size,(SELECT recorded FROM diagnostic_queue ORDER BY seq LIMIT 1) oldest FROM diagnostic_queue",
            );
        const reading: Reading = {
          at,
          online,
          markets,
          metrics: {
            ...metrics,
            ...(await resource()),
            uptime: Math.floor(process.uptime()),
            queue: backlog!.n,
            oldest: backlog!.oldest?.getTime() ?? null,
            queueMiB: backlog!.size / 1048576,
            acknowledged,
            dbAt: checked,
            db: dbSize,
            tracked: markets.length,
            stale: markets.filter((m) => !m.running).length,
          },
        };
        if (staging) {
          await publishStaging(url!, token!, reading);
          acknowledged = Date.now();
          return;
        }
        await changeHealth(db, (s) => evaluate(s, reading));
        latest = reading;
        void drain();
      } catch {
        console.warn("Houston sample unavailable");
      } finally {
        sampling = false;
      }
    }
    if (!staging)
      void changeHealth(db, () => [])
        .then(async () => {
          let after = 0;
          for (;;) {
            const rows = await db.all<{ id: number }>(
              `WITH page AS (
 SELECT id,username,chat,registered_at,last_active FROM users LEFT JOIN user_presence ON uid=id WHERE id>$1 ORDER BY id LIMIT 250 FOR UPDATE OF users),
 added AS (INSERT INTO diagnostic_queue(payload) SELECT jsonb_build_object('type','account','uid',id,
 'username',coalesce(username,''),'linked',chat IS NOT NULL,'registered',floor(extract(epoch FROM registered_at)*1000),
 'active',floor(extract(epoch FROM last_active)*1000)) FROM page)
 SELECT id FROM page ORDER BY id`,
              after,
            );
            if (rows.length < 250) break;
            after = rows.at(-1)!.id;
          }
        })
        .catch(() => console.warn("Account refresh unavailable"));
    void sample();
    timer = setInterval(sample, 10000);
  }
  return {
    phase,
    start,
    outcome,
    enabled: !!url && !staging,
    stop: () => clearInterval(timer),
  };
}
