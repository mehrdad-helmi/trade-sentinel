import { maintainServices, serviceSamples } from "./services.ts";
import type { Database } from "../database.ts";
import type { Packet, Reading, Transition } from "./contract.ts";

async function recordIncident(db: Database, event: Transition) {
  const { key, opened, ended, notify } = event;
  const row = await db.one(
    `INSERT INTO incidents(condition,opened,ended) VALUES($1,$2,$3)
 ON CONFLICT(condition,opened) DO UPDATE SET ended=coalesce(incidents.ended,excluded.ended) RETURNING id,ended`,
    key,
    new Date(opened),
    ended === null ? null : new Date(ended),
  );
  // A replayed incident that has already cleared needs no stale notice.
  if (ended !== null && row) {
    const cancelled = await db.query(
      "DELETE FROM notices WHERE incident=$1 AND NOT recovery AND sent IS NULL",
      row.id,
    );
    if (cancelled.rowCount) return;
  }
  if (notify && row && !!row.ended === !!ended)
    await db.query(
      "INSERT INTO notices(incident,recovery) VALUES($1,$2) ON CONFLICT DO NOTHING",
      row.id,
      ended !== null,
    );
}
async function ingestEvent(
  db: Database,
  { data: e, at, id }: Packet["events"][number],
) {
  const time = new Date(at);
  if (
    !(
      await db.query(
        "INSERT INTO received(id) VALUES($1) ON CONFLICT DO NOTHING",
        id,
      )
    ).rowCount
  )
    return;
  switch (e.type) {
    case "incident":
      return recordIncident(db, e);
    case "account":
      await db.query(
        `INSERT INTO accounts VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(uid) DO UPDATE SET
 username=excluded.username,registered=excluded.registered,linked=excluded.linked,
 active=greatest(accounts.active,excluded.active),updated=excluded.updated WHERE accounts.updated<=excluded.updated`,
        e.uid,
        e.username,
        e.registered ? new Date(e.registered) : null,
        e.linked,
        e.active ? new Date(e.active) : null,
        time,
      );
      break;
    case "removed":
      await db.query(
        "DELETE FROM accounts WHERE uid=$1 AND updated<=$2",
        e.uid,
        time,
      );
      break;
    case "activity":
      await db.query(
        "INSERT INTO activity VALUES ($1,($2::timestamptz AT TIME ZONE 'Asia/Tehran')::date) ON CONFLICT DO NOTHING",
        e.uid,
        time,
      );
      await db.query(
        "UPDATE accounts SET active=greatest(active,$2) WHERE uid=$1",
        e.uid,
        time,
      );
      break;
    case "send":
      await db.query(
        "INSERT INTO sends VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
        id,
        e.uid,
        time,
        e.result,
      );
      break;
  }
}

export async function ingest(db: Database, batch: Packet) {
  await db.transaction(async () => {
    await db.query("SELECT pg_advisory_xact_lock(753662305)");
    for (const e of batch.events) await ingestEvent(db, e);
    const s = batch.sample;
    await db.query(
      "UPDATE latest SET replaying=$1 WHERE replaying<>$1",
      batch.more,
    );
    if (!s) return;
    const at = new Date(s.at);
    if (
      !(
        await db.query(
          `INSERT INTO latest(sampled,payload,replaying) VALUES($1,$2,$3)
 ON CONFLICT(singleton) DO UPDATE SET sampled=excluded.sampled,payload=excluded.payload WHERE latest.sampled<excluded.sampled`,
          at,
          s,
          batch.more,
        )
      ).rowCount
    )
      return;
    await db.query(
      "INSERT INTO readings VALUES($1,$2) ON CONFLICT DO NOTHING",
      at,
      s.metrics,
    );
    // Keep one point per minute per market, plus all state changes.
    await db.query(
      `INSERT INTO market_history
 SELECT m->>'symbol',$1,m FROM jsonb_array_elements($2::jsonb) m
 LEFT JOIN LATERAL (SELECT status,sampled FROM market_history WHERE symbol=m->>'symbol' ORDER BY sampled DESC LIMIT 1) prev ON true
 WHERE prev.sampled IS NULL OR prev.sampled <= $1::timestamptz-interval '60 seconds'
 OR (prev.status - ARRAY['quoteAt','priceAt','restAt','analysisAt']) IS DISTINCT FROM (m - ARRAY['quoteAt','priceAt','restAt','analysisAt'])
 ON CONFLICT DO NOTHING`,
      at,
      JSON.stringify(s.markets),
    );
  });
}

const day = "(now() AT TIME ZONE 'Asia/Tehran')::date";
export async function maintain(db: Database) {
  await db.transaction(async () => {
    await maintainServices(db);
    // Include missed days after outages and recompute a partial day on restart.
    const from = await db.one<{ n: number }>(
      `SELECT greatest(1,coalesce(${day}-max(day),365))::int n FROM daily`,
    );
    const lookback = Math.min(365, Number(from?.n ?? 1));
    await db.query(
      `INSERT INTO daily
 SELECT d,jsonb_build_object(
 'cpu',round(avg((metrics->>'cpuPct')::numeric),1),'ram',round(avg((metrics->>'memoryPct')::numeric),1),
 'stale',max((metrics->>'stale')::int),'samples',count(sampled),
 'registrations',(SELECT count(*) FROM accounts WHERE (registered AT TIME ZONE 'Asia/Tehran')::date=d),
 'daily',(SELECT count(*) FROM activity WHERE day=d),
 'weekly',(SELECT count(distinct uid) FROM activity WHERE day BETWEEN d-6 AND d),
 'monthly',(SELECT count(distinct uid) FROM activity WHERE day BETWEEN d-29 AND d),
 'failures',(SELECT count(*) FROM sends WHERE result='Failed' AND sent>=d::timestamp AT TIME ZONE 'Asia/Tehran' AND sent<(d+1)::timestamp AT TIME ZONE 'Asia/Tehran'))
 FROM (SELECT (${day}-n) d FROM generate_series(0,$1::int) n) days LEFT JOIN readings ON
 sampled>=d::timestamp AT TIME ZONE 'Asia/Tehran' AND sampled<(d+1)::timestamp AT TIME ZONE 'Asia/Tehran'
 GROUP BY d HAVING count(sampled)>0 OR EXISTS(SELECT FROM activity WHERE day=d) OR EXISTS(SELECT FROM sends WHERE sent>=d::timestamp AT TIME ZONE 'Asia/Tehran' AND sent<(d+1)::timestamp AT TIME ZONE 'Asia/Tehran')
 ON CONFLICT(day) DO UPDATE SET totals=excluded.totals`,
      lookback,
    );
    for (const [table, column] of [
      ["readings", "sampled"],
      ["market_history", "sampled"],
      ["sends", "sent"],
    ]) {
      await db.query(`DELETE FROM ${table} WHERE ctid IN (SELECT ctid FROM ${table} WHERE ${column}<now()-interval '30 days'
 AND (EXISTS(SELECT 1 FROM daily WHERE day=(${column} AT TIME ZONE 'Asia/Tehran')::date) OR ${column}<now()-interval '12 months') LIMIT 25000)`);
    }
    await db.query(
      `DELETE FROM activity WHERE day<${day}-30 AND day IN (SELECT day FROM daily)`,
    );
    await db.query(
      "DELETE FROM received WHERE recorded<now()-interval '31 days'",
    );
    await db.query(
      "DELETE FROM daily WHERE day<current_date-interval '12 months'",
    );
    await db.query(
      "DELETE FROM incidents WHERE ended<now()-interval '12 months'",
    );
    await db.query("DELETE FROM sessions WHERE expires<now()");
    await db.query("DELETE FROM enrollment WHERE expires<now()");
  });
}

export async function overview(db: Database) {
  const sample = (
    await db.one<{ payload: Reading }>("SELECT payload FROM latest")
  )?.payload;
  const incidents = await db.all(
    "SELECT * FROM incidents WHERE ended IS NULL ORDER BY opened DESC LIMIT 10",
  );
  const telegram =
    await db.one(`SELECT count(*) FILTER(WHERE result='Accepted')::int accepted,
 count(*) FILTER(WHERE result='Failed')::int failed,count(*) FILTER(WHERE result='Skipped')::int skipped,
 max(sent) FILTER(WHERE result='Accepted') AS last FROM sends WHERE sent>now()-interval '24 hours'`);
  const users =
    await db.one(`SELECT count(*)::int total,count(*) FILTER(WHERE linked)::int linked,
 count(*) FILTER(WHERE active>=now()-interval '5 minutes')::int active,
 (SELECT count(*) FROM activity WHERE day=${day})::int AS daily,
 (SELECT count(distinct uid) FROM activity WHERE day>=${day}-6)::int weekly,
 (SELECT count(distinct uid) FROM activity WHERE day>=${day}-29)::int monthly FROM accounts`);
  return {
    sample,
    services: await serviceSamples(db),
    incidents,
    users,
    telegram,
    now: Date.now(),
    since: (await db.one("SELECT min(sampled) start FROM readings"))?.start,
  };
}

export async function details(
  db: Database,
  page: string,
  q: string,
  offset: number,
  days: number,
) {
  const byId = /^id:[0-9]+$/.test(q);
  if (byId) q = q.slice(3);
  const query = byId ? null : "%" + q.replace(/[\\%_]/g, "\\$&") + "%";
  if (page === "users")
    return db.all(
      `SELECT uid,username,registered,active,linked,
 (SELECT count(*)::int FROM sends WHERE uid=a.uid AND result='Failed') failures,
 (SELECT max(sent) FROM sends WHERE uid=a.uid AND result='Failed') last FROM accounts a
 WHERE username ILIKE $1 OR uid::text=$2 ORDER BY uid LIMIT 26 OFFSET $3`,
      query,
      q,
      offset,
    );
  if (page === "incidents")
    return db.all(
      `SELECT i.*,n.attempts,n.sent FROM incidents i LEFT JOIN notices n ON n.incident=i.id AND n.recovery=(i.ended IS NOT NULL)
 WHERE condition ILIKE $1 ORDER BY ended IS NULL DESC,opened DESC,id DESC LIMIT 26 OFFSET $2`,
      query,
      offset,
    );
  if (page === "telegram")
    return db.all(
      `SELECT s.uid,a.username,s.result,s.sent FROM sends s LEFT JOIN accounts a USING(uid)
 WHERE $1='' OR a.username ILIKE $2 OR s.uid::text=$1 OR s.result ILIKE $2 ORDER BY sent DESC,s.id LIMIT 26 OFFSET $3`,
      q,
      query,
      offset,
    );
  if (page === "market")
    return db.all(
      `SELECT sampled,status FROM market_history WHERE symbol=$1 ORDER BY sampled DESC LIMIT 26 OFFSET $2`,
      q,
      offset,
    );
  if (page === "daily")
    return db.all(
      "SELECT day::text,totals FROM daily ORDER BY day DESC LIMIT 366",
    );
  return db.all(
    `SELECT date_bin($1::interval,sampled,'2000-01-01'::timestamptz) AS bucket,
 avg((metrics->>'cpuPct')::float8) cpu,avg((metrics->>'memoryPct')::float8) ram,
 avg((metrics->>'analysisMs')::float8) analysis,max((metrics->>'stale')::int) stale
 FROM readings WHERE sampled>=now()-$2::interval GROUP BY bucket ORDER BY bucket`,
    days === 1 ? "10 minutes" : days === 7 ? "1 hour" : "6 hours",
    days + " days",
  );
}
