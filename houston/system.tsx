import { Controls } from "./controls";
import type { ReactNode } from "react";
import { Database, Server, Activity, FlaskConical } from "lucide-react";
import type {
  Reading,
  Service,
  ServiceSamples,
  DatabaseStats,
  Snapshot,
} from "../src/houston/contract";
import {
  num,
  span,
  age,
  stamp,
  Tiles,
  Panel,
  Table,
  Badge,
  Trends,
} from "./display";

const names = {
  production: "Production",
  staging: "Staging",
  houston: "Houston",
  postgres: "PostgreSQL",
};
const icons = {
  production: Server,
  staging: FlaskConical,
  houston: Activity,
  postgres: Database,
};
const order: Service[] = ["production", "staging", "houston", "postgres"];
const owners = {
  chita: "production",
  chita_staging: "staging",
  houston: "houston",
} as const;
const fresh = (time: number | undefined, now: number) =>
  time !== undefined && now - time <= 45000;
function capacity(value: number | null | undefined) {
  return (
    <Badge
      text={
        value == null
          ? "Unknown"
          : value >= 85
            ? "Critical"
            : value >= 70
              ? "Warning"
              : "Healthy"
      }
    />
  );
}
function bytes(n?: number | null) {
  if (n == null) return "Unknown";
  const i = Math.min(4, Math.floor(Math.log2(Math.max(1, n)) / 10));
  return num(n / 1024 ** i, [" B", " KiB", " MiB", " GiB", " TiB"][i]);
}
function hitRate(d: DatabaseStats) {
  return d.reads + d.hits ? num((d.hits * 100) / (d.hits + d.reads), "%") : "—";
}
function Meter({
  label,
  value,
}: {
  label: string;
  value: number | undefined | null;
}) {
  return (
    <div className="meter">
      <div className="row">
        <small>{label}</small>
        <b>{num(value, "%")}</b>
      </div>
      <div className="track">
        <i
          className={value != null && value >= 70 ? "hot" : ""}
          style={{ width: Math.max(0, Math.min(100, value ?? 0)) + "%" }}
        />
      </div>
    </div>
  );
}
type Pair = [string, ReactNode];
function Facts({ items }: { items: Pair[] }) {
  return (
    <dl className="facts">
      {items.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
function containerFacts(c: Snapshot["rows"][Service]): Pair[] {
  return [
    ["CPU capacity", num(c.cores, c.cores === 1 ? " core" : " cores")],
    ["Memory used / limit", bytes(c.memory) + " / " + bytes(c.cap)],
    ["Restarts", num(c.restarts)],
    ["Tasks", num(c.tasks)],
    ["Network received", bytes(c.rx)],
    ["Network sent", bytes(c.tx)],
    ["Disk read", bytes(c.reads)],
    ["Disk written", bytes(c.writes)],
  ];
}
export function System({
  sample,
  services,
  now,
  initial,
}: {
  sample?: Reading;
  services: ServiceSamples;
  now: number;
  initial: string;
}) {
  const all = { production: sample, ...services };
  const pg = services.postgres?.metrics,
    host = pg?.snapshot;
  const db = pg?.databases.find((d) => initial === "db-" + d.name);
  const overall = !db && !order.some((key) => key === initial);
  const vps = services.host?.metrics;
  const selected = db
    ? "postgres"
    : (order.find((key) => key === initial) ?? "production");
  const current = all[selected],
    m = current?.metrics,
    c = host?.rows[selected];
  const stopped = c?.state === "exited";
  const isLive = !stopped && fresh(current?.at, now);
  const cards = order.map((key) => {
    const r = host?.rows[key],
      app = all[key];
    const offline = r && ["exited", "missing", "dead"].includes(r.state);
    const label =
      !fresh(host?.at, now) || !r
        ? "Unknown"
        : r.state === "exited"
          ? "Stopped"
          : r.state !== "healthy"
            ? r.state[0].toUpperCase() + r.state.slice(1)
            : fresh(app?.at, now)
              ? "Healthy"
              : "Stale";
    const Icon = icons[key];
    const uptime =
      r?.started &&
      Date.parse(r.started) > 0 &&
      !["exited", "missing", "dead"].includes(r.state)
        ? span(host!.at - Date.parse(r.started))
        : !offline && app && "uptime" in app.metrics
          ? span(app.metrics.uptime * 1000)
          : "—";
    return (
      <a
        className="machine"
        href={"#System/" + key}
        key={key}
        aria-current={!overall && key === selected && !db ? "page" : undefined}
      >
        <span className="row">
          <span className="machine-name">
            <Icon size={17} />
            {names[key]}
          </span>
          <Badge text={label} />
        </span>
        <Meter
          label="CPU"
          value={offline ? null : (r?.cpuPct ?? app?.metrics.cpuPct)}
        />
        <Meter
          label="Memory"
          value={
            r?.memory != null && r.cap
              ? (100 * r.memory) / r.cap
              : offline
                ? null
                : app?.metrics.memoryPct
          }
        />
        <small>Uptime · {uptime}</small>
      </a>
    );
  });
  const facts: Pair[] = [];
  if (m && "uptime" in m) {
    facts.push(
      ["Process uptime", span(m.uptime * 1000)],
      ["Memory limit", num(m.memoryLimit, " MiB")],
      ["Process CPU", num(m.cpu, "%")],
      ["Process memory", num(m.ram, " MiB")],
      ["Database size", num(m.db, " MiB")],
      ["Database checked", age(m.dbAt, now)],
    );
    if ("tracked" in m) {
      facts.push(
        ["Markets tracked", m.tracked],
        ["Stale markets", m.stale],
        [
          "WebSocket",
          isLive ? (m.stream ? "Connected" : "Disconnected") : "Unknown",
        ],
        ["Analysis duration", num(m.analysisMs, " ms")],
        ["REST requests", num(m.calls)],
        ["Market data", num(m.mb, " MiB")],
        ["Rate limits", num(m.limited)],
        ["History gaps", num(m.gaps)],
        ["Telegram polling", isLive ? m.polling : "Unknown"],
        ["Failed alerts", num(m.failed)],
        ["Last acknowledgment", age(m.acknowledged, now)],
        ["Last sample", stamp(current?.at)],
      );
      if (selected === "production")
        facts.push(
          ["Queued events", num(m.queue)],
          ["Queue storage", num(m.queueMiB, " MiB")],
          ["Oldest event", m.oldest ? age(m.oldest, now) : "None"],
        );
    } else {
      facts.push(
        ["Open incidents", m.open],
        ["Pending notifications", m.pending],
        ["Database connections", m.connections],
        ["Query time", num(m.latencyMs, " ms")],
        ["Production sample", age(m.incoming, now)],
        ["Staging sample", age(services.staging?.at ?? null, now)],
      );
    }
  } else if (pg && selected === "postgres") {
    facts.push(
      ["Connections", pg.connections + " / " + pg.limit],
      ["Databases tracked", pg.databases.length],
      ["Houston query time", num(pg.latencyMs, " ms")],
      ["Database samples", age(current?.at ?? null, now)],
    );
  }
  return (
    <>
      {overall ? (
        <>
          <div className="row">
            <h2>Overall system · VPS</h2>
            <small>{age(services.host?.at ?? null, now)}</small>
          </div>
          {!fresh(services.host?.at, now) && (
            <p role="status">
              Live VPS metrics unavailable. Any values shown are the last
              readings.
            </p>
          )}
          {vps && (
            <Tiles
              values={[
                [
                  "CPU",
                  num(vps.cpuPct, "%"),
                  num(vps.cores, " vCPU") + " · Load " + num(vps.load),
                ],
                [
                  "Memory",
                  num(vps.memoryPct, "%"),
                  bytes(vps.available) + " available of " + bytes(vps.memory),
                ],
                [
                  "Root disk",
                  num(vps.diskPct, "%"),
                  bytes(vps.free) + " free of " + bytes(vps.disk),
                ],
                [
                  "Uptime",
                  span(vps.uptime * 1000),
                  vps.swap
                    ? "Swap " + bytes(vps.swapUsed) + " / " + bytes(vps.swap)
                    : "No swap configured",
                ],
              ]}
            />
          )}
        </>
      ) : (
        <a href="#System" style={{ justifySelf: "start" }}>
          ← Overall system
        </a>
      )}
      <div className="row">
        <h2>Containers</h2>
        <small>Docker readings · {age(host?.at ?? null, now)}</small>
      </div>
      <div className="machines">{cards}</div>
      {!fresh(host?.at, now) && (
        <p className="muted">
          Docker readings unavailable. Showing the last known values where
          available.
        </p>
      )}
      {!overall && !db && (
        <>
          <Panel
            title={names[selected] + " · container"}
            action={
              <small>
                {c?.started
                  ? "Started " + stamp(c.started)
                  : "Waiting for Docker data"}
              </small>
            }
          >
            {(selected === "staging" || selected === "production") &&
              (c?.started &&
              fresh(host?.at, now) &&
              ["healthy", "unhealthy", "starting", "exited"].includes(
                c.state,
              ) ? (
                <Controls
                  key={selected + c.started + stopped}
                  service={selected}
                  started={c.started}
                  stopped={stopped}
                />
              ) : (
                <p className="muted">
                  Waiting for current container status before enabling controls.
                </p>
              ))}
            {stopped ? (
              <p className="muted">
                Stopped. This application is using no CPU or memory.
              </p>
            ) : c ? (
              <Facts items={containerFacts(c)} />
            ) : (
              <p className="muted">No container sample yet.</p>
            )}
            {!stopped && (
              <p className="muted">
                CPU and memory use a percentage of available capacity. Network
                and disk counters are cumulative for this container.
              </p>
            )}
          </Panel>
          {m && "uptime" in m && !stopped && (
            <Tiles
              values={[
                ["CPU capacity", num(m.cpuPct, "%"), capacity(m.cpuPct)],
                [
                  "Memory capacity",
                  num(m.memoryPct, "%"),
                  capacity(m.memoryPct),
                ],
                [
                  "Database size",
                  num(m.db, " MiB"),
                  "Checked " + age(m.dbAt, now),
                ],
                ["Process uptime", span(m.uptime * 1000)],
              ]}
            />
          )}
          <Panel
            title={
              names[selected] +
              (selected === "postgres" ? " · server" : " · application")
            }
            action={<small>{age(current?.at ?? null, now)}</small>}
          >
            {!isLive && (
              <p role="status">
                {stopped
                  ? "Application stopped. Showing the last sample."
                  : current
                    ? "Updates interrupted. Showing the last sample."
                    : "Waiting for the first sample."}
              </p>
            )}
            <Facts items={facts} />
            {selected !== "postgres" && (
              <p className="muted">
                Process CPU is relative to one core. Process memory is resident
                memory. Counters reset on restart.
              </p>
            )}
          </Panel>
        </>
      )}
      <Panel
        title="Databases"
        action={
          <small>
            Shared PostgreSQL server · {age(services.postgres?.at ?? null, now)}
          </small>
        }
      >
        <Table
          labels={[
            "Database",
            "Application",
            "Size",
            "Connections",
            "Commits",
            "Rollbacks",
            "Cache hits",
          ]}
          rows={(pg?.databases ?? []).map((d) => {
            const s = all[owners[d.name]];
            return [
              <a
                href={"#System/db-" + d.name}
                aria-current={db?.name === d.name ? "page" : undefined}
              >
                {d.name} →
              </a>,
              names[owners[d.name]],
              num(s?.metrics.db, " MiB"),
              num(d.connections),
              num(d.commits),
              num(d.rollbacks),
              hitRate(d),
            ];
          })}
        />
        <p className="muted">
          Select a database for details. CPU and memory are shared across all
          three databases.
        </p>
      </Panel>
      {db && (
        <Panel
          title={db.name + " · database"}
          action={<a href="#System/postgres">PostgreSQL server →</a>}
        >
          <Facts
            items={[
              ["Database size", num(all[owners[db.name]]?.metrics.db, " MiB")],
              [
                "Size checked",
                age(all[owners[db.name]]?.metrics.dbAt ?? null, now),
              ],
              ["Connections", num(db.connections)],
              ["Buffer cache hit rate", hitRate(db)],
              ["Blocks read", num(db.reads)],
              ["Cache hits", num(db.hits)],
              ["Committed transactions", num(db.commits)],
              ["Rolled back", num(db.rollbacks)],
              ["Deadlocks", num(db.deadlocks)],
              ["Temporary data", bytes(db.temp)],
              ["Statistics reset", stamp(db.reset)],
            ]}
          />
        </Panel>
      )}
      <Trends
        at={now}
        service={overall ? "host" : selected}
        database={db?.name}
      />
    </>
  );
}
