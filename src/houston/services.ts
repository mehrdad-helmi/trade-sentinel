import { readFile } from "node:fs/promises";
import {
  snapshot,
  type DatabaseStats,
  type PostgresMetrics,
  type Snapshot,
} from "./contract.ts";
import type { Database } from "../database.ts";
import type {
  HoustonMetrics,
  ServiceSamples,
  StagingSample,
} from "./contract.ts";
import { resources } from "./resources.ts";

export type Auxiliary = keyof ServiceSamples;

export async function recordService(
  db: Database,
  ...[service, sample]:
    | ["host", NonNullable<ServiceSamples["host"]>]
    | ["staging", StagingSample]
    | ["houston", NonNullable<ServiceSamples["houston"]>]
    | ["postgres", NonNullable<ServiceSamples["postgres"]>]
) {
  await db.query(
    "INSERT INTO service_readings(service,sampled,metrics) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
    service,
    new Date(sample.at),
    sample.metrics,
  );
}

// One indexed latest-reading lookup per service, even when one has stopped.
export async function serviceSamples(db: Database): Promise<ServiceSamples> {
  const rows = await db.all(`
   SELECT service, extract(epoch FROM sampled)::float8 * 1000 AS at, metrics
   FROM (VALUES ('host'),('staging'),('houston'),('postgres')) AS requested(service)
   CROSS JOIN LATERAL (SELECT sampled,metrics FROM service_readings r
     WHERE r.service=requested.service ORDER BY sampled DESC LIMIT 1) latest`);
  return Object.fromEntries(
    rows.map(({ service, at, metrics }) => [service, { at, metrics }]),
  );
}

async function hostSnapshot(at: number): Promise<Snapshot | null> {
  try {
    const parsed = snapshot.safeParse(
      JSON.parse(await readFile("/run/houston/latest.json", "utf8")),
    );
    return parsed.success && Math.abs(parsed.data.at - at) < 45000
      ? parsed.data
      : null;
  } catch {
    return null;
  }
}
export function monitorHouston(db: Database, readHost = hostSnapshot) {
  const usage = resources();
  let dbAt = 0,
    size = 0,
    busy = false,
    historyAt = 0;
  return async () => {
    if (busy) return;
    busy = true;
    try {
      const at = Date.now();
      if (at - dbAt >= 60000) {
        const row = await db.one(
          "SELECT pg_database_size(current_database())::float8 / 1048576 AS size",
        );
        size = row!.size;
        dbAt = at;
      }
      const host = await readHost(at);
      const pg = host?.rows.postgres;
      const start = performance.now();
      const stats = await db.one<{
        open: number;
        pending: number;
        connections: number;
        incoming: number | null;
      }>(`
        SELECT (SELECT count(*)::int FROM incidents WHERE ended IS NULL) AS open,
        (SELECT count(*)::int FROM notices WHERE sent IS NULL) AS pending,
        (SELECT count(*)::int FROM pg_stat_activity WHERE datname=current_database()) AS connections,
        (SELECT extract(epoch FROM sampled)::float8 * 1000 FROM latest) AS incoming`);
      const latencyMs = performance.now() - start;
      // Only aggregate counters from the shared server. No cross-database sessions or access grants.
      const databases =
        await db.all<DatabaseStats>(`SELECT datname AS name,numbackends AS connections,
        xact_commit::float8 AS commits,xact_rollback::float8 AS rollbacks,blks_hit::float8 AS hits,
        blks_read::float8 AS reads,deadlocks::float8 AS deadlocks,temp_bytes::float8 AS temp,stats_reset AS reset
        FROM pg_stat_database WHERE datname IN ('chita','chita_staging','houston') ORDER BY datname`);
      const pool = await db.one<{ connections: number; capacity: number }>(
        "SELECT sum(numbackends)::int AS connections,current_setting('max_connections')::int AS capacity FROM pg_stat_database",
      );
      const postgres: PostgresMetrics = {
        cpuPct: pg?.cpuPct ?? null,
        memoryPct:
          pg?.cap && pg.memory !== undefined
            ? (100 * pg.memory) / pg.cap
            : null,
        snapshot: host ? { at: host.at, rows: host.rows } : null,
        latencyMs,
        databases,
        connections: pool!.connections,
        limit: pool!.capacity,
      };
      const metrics: HoustonMetrics = {
        ...stats!,
        latencyMs,
        ...(await usage()),
        uptime: Math.floor(process.uptime()),
        db: size,
        dbAt,
      };
      await db.transaction(async () => {
        if (host?.system)
          await recordService(db, "host", {
            at: host.at,
            metrics: host.system,
          });
        await recordService(db, "houston", { at, metrics });
        await recordService(db, "postgres", { at, metrics: postgres });
        if (at - historyAt >= 60000) {
          const sizes =
            await db.one(`SELECT (SELECT payload->'metrics'->'db' FROM latest WHERE sampled>now()-interval '45 seconds') AS chita,
            (SELECT metrics->'db' FROM service_readings WHERE service='staging' AND sampled>now()-interval '45 seconds' ORDER BY sampled DESC LIMIT 1) AS chita_staging`);
          for (const d of databases) {
            await db.query(
              "INSERT INTO service_readings VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
              "db-" + d.name,
              new Date(at),
              {
                connections: d.connections,
                size: d.name === "houston" ? size : (sizes?.[d.name] ?? null),
                commits: d.commits,
                hits:
                  d.hits + d.reads ? (100 * d.hits) / (d.hits + d.reads) : null,
              },
            );
          }
        }
      });
      if (at - historyAt >= 60000) historyAt = at;
    } finally {
      busy = false;
    }
  };
}

export async function maintainServices(db: Database) {
  // Recompute the current reporting day and the previous partial day after downtime.
  await db.query(`
    WITH cutoffs AS MATERIALIZED (
      SELECT service,coalesce(max(day)::timestamp AT TIME ZONE 'Asia/Tehran','-infinity'::timestamptz) AS since
      FROM (VALUES ('host'),('houston'),('staging'),('postgres'),('db-chita'),('db-chita_staging'),('db-houston')) AS keys(service)
      LEFT JOIN service_daily USING(service) GROUP BY service
    )
    INSERT INTO service_daily(service,day,totals)
    SELECT r.service,(sampled AT TIME ZONE 'Asia/Tehran')::date AS d,
    jsonb_build_object('cpu',avg((metrics->>'cpuPct')::float8),
      'ram',avg((metrics->>'memoryPct')::float8),'stale',max((metrics->>'stale')::int),
      'disk',avg((metrics->>'diskPct')::float8),'load',avg((metrics->>'load')::float8),
      'analysis',avg((metrics->>'analysisMs')::float8),
      'latency',avg((metrics->>'latencyMs')::float8),'pending',max((metrics->>'pending')::int),
      'connections',max((metrics->>'connections')::int),'size',avg((metrics->>'size')::float8),'hits',avg((metrics->>'hits')::float8),
      'commits',max((metrics->>'commits')::float8),'samples',count(*))
    FROM service_readings r JOIN cutoffs c ON c.service=r.service AND r.sampled>=c.since
    GROUP BY r.service,d
    ON CONFLICT(service,day) DO UPDATE SET totals=excluded.totals`);
  await db.query(`DELETE FROM service_readings WHERE ctid IN (
    SELECT r.ctid FROM service_readings r JOIN service_daily d ON r.service=d.service
    AND (r.sampled AT TIME ZONE 'Asia/Tehran')::date=d.day
    WHERE r.sampled<now()-interval '30 days' ORDER BY sampled LIMIT 25000)`);
  await db.query(
    "DELETE FROM service_daily WHERE day<current_date-interval '12 months'",
  );
}

export async function serviceHistory(
  db: Database,
  service: Auxiliary,
  days: number,
  database?: DatabaseStats["name"],
) {
  const key = database ? "db-" + database : service;
  if (days === 365)
    return db.all(
      "SELECT day::text,totals FROM service_daily WHERE service=$1 ORDER BY day DESC LIMIT 366",
      key,
    );
  return db.all(
    `SELECT date_bin($2::interval,sampled,'2000-01-01'::timestamptz) AS bucket,
    avg((metrics->>'cpuPct')::float8) cpu,avg((metrics->>'memoryPct')::float8) ram,
    avg((metrics->>'diskPct')::float8) disk,avg((metrics->>'load')::float8) load,
    avg((metrics->>'analysisMs')::float8) analysis,max((metrics->>'stale')::int) stale,
    avg((metrics->>'latencyMs')::float8) latency,max((metrics->>'pending')::int) pending,max((metrics->>'connections')::int) connections,
    avg((metrics->>'size')::float8) size,avg((metrics->>'hits')::float8) hits,max((metrics->>'commits')::float8) commits
    FROM service_readings WHERE service=$1 AND sampled>=now()-$3::interval GROUP BY bucket ORDER BY bucket`,
    key,
    days === 1 ? "10 minutes" : days === 7 ? "1 hour" : "6 hours",
    days + " days",
  );
}
