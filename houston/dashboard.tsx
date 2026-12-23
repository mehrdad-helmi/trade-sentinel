import { useState, useEffect, type ReactNode } from "react";
import { ArrowRight, TriangleAlert, CheckCircle2, Search } from "lucide-react";
import type { Reading, Market } from "../src/houston/contract";
import { resourceLevel } from "../src/houston/conditions";
import { request } from "./access";

type Incident = {
  id: string;
  condition: string;
  opened: string;
  ended: string | null;
  attempts: number | null;
  sent: string | null;
};
type User = {
  uid: number;
  username: string;
  linked: boolean;
  active: string | null;
  registered: string | null;
  failures: number;
  last: string | null;
};
type Send = { uid: number; username: string; sent: string; result: string };
type Sample = {
  bucket: string;
  cpu: number | null;
  ram: number | null;
  analysis: number;
  stale: number;
};
type Daily = {
  day: string;
  totals: {
    cpu: number;
    ram: number;
    daily: number;
    weekly: number;
    monthly: number;
    registrations: number;
    failures: number;
    stale: number;
  };
};
type History = { sampled: string; status: Market };
export type Summary = {
  now: number;
  sample?: Reading;
  incidents: Incident[];
  since: string | null;
  users: {
    total: number;
    active: number;
    daily: number;
    weekly: number;
    monthly: number;
    linked: number;
  };
  telegram: {
    accepted: number;
    failed: number;
    skipped: number;
    last: string | null;
  };
};
export const pages = [
  "Overview",
  "Markets",
  "System",
  "Telegram",
  "Users",
  "Incidents",
] as const;
export type Page = (typeof pages)[number];
const num = (n: number | null | undefined, unit = "") =>
  n == null
    ? "Unknown"
    : n.toLocaleString("en", { maximumFractionDigits: 1 }) + unit;
const stamp = (time: number | string | null | undefined) =>
  time
    ? new Date(time).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
function span(ms: number) {
  const n = Math.max(0, Math.floor(ms / 1000));
  return n < 60
    ? n + "s"
    : n < 3600
      ? Math.floor(n / 60) + "m " + (n % 60) + "s"
      : n < 86400
        ? Math.floor(n / 3600) + "h " + Math.floor((n % 3600) / 60) + "m"
        : Math.floor(n / 86400) + "d";
}
function age(time: string | number | null, now: number) {
  return time ? span(now - Number(new Date(time))) + " ago" : "Unknown";
}
function Tiles({ values }: { values: [string, ReactNode, ReactNode?][] }) {
  return (
    <div className="tiles">
      {values.map(([label, value, note]) => (
        <article key={label}>
          <small>{label}</small>
          <strong>{value}</strong>
          {note && <div>{note}</div>}
        </article>
      ))}
    </div>
  );
}
function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="row">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
function Table({ labels, rows }: { labels: string[]; rows: ReactNode[][] }) {
  return rows.length ? (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {labels.map((key) => (
              <th key={key}>{key}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={labels[j]} data-label={labels[j]}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="muted">No matching records yet.</p>
  );
}
function Badge({ text }: { text: string }) {
  const tone = [
    "Critical",
    "Failed",
    "Offline",
    "Paused",
    "Unavailable",
    "Open",
  ].includes(text)
    ? "bad"
    : [
          "Healthy",
          "Connected",
          "Fresh",
          "Running",
          "Accepted",
          "Live",
          "Online",
          "Resolved",
        ].includes(text)
      ? "good"
      : "neutral";
  return <span className={"badge " + tone}>{text}</span>;
}
function useList<T>(path: string, at: number) {
  const [state, set] = useState<{ path: string; rows: T[]; error: boolean }>();
  useEffect(() => {
    let current = true;
    if (!path) return;
    const id = setTimeout(() => {
      void request<T[]>("details?" + path)
        .then((rows) => {
          if (current) set({ path, rows, error: false });
        })
        .catch(() => {
          if (current) set({ path, rows: [], error: true });
        });
    }, 180);
    return () => {
      current = false;
      clearTimeout(id);
    };
  }, [path, at]);
  if (!path) return {};
  if (state?.path !== path) return { status: <p>Loading…</p> };
  return state.error
    ? { status: <p role="alert">Could not load these records.</p> }
    : { rows: state.rows };
}
function Chart({
  title,
  points,
  unit = "",
  gap,
}: {
  title: string;
  points: { at: string; value: number | null }[];
  unit?: string;
  gap: number;
}) {
  const values = points.flatMap((x) => (x.value === null ? [] : [x.value]));
  if (!values.length)
    return (
      <Panel title={title}>
        <p>Waiting for measurements.</p>
      </Panel>
    );
  const max = Math.max(1, ...values),
    times = points.map((p) => Date.parse(p.at)),
    start = times[0],
    end = times.at(-1)!;
  let pen = false;
  const path = points
    .map(({ value }, i) => {
      if (value === null) {
        pen = false;
        return "";
      }
      const x = ((times[i] - start) * 600) / Math.max(1, end - start),
        y = 100 - (94 * value) / max;
      const move = pen && times[i] - times[i - 1] <= gap ? "L" : "M";
      pen = true;
      return move + x + "," + y + "l0.1,0";
    })
    .join(" ");
  return (
    <Panel
      title={title}
      action={<small>Peak {num(Math.max(...values), unit)}</small>}
    >
      <svg
        role="img"
        aria-label={title + " trend, latest " + num(values.at(-1), unit)}
        className="chart"
        viewBox="0 0 600 106"
        preserveAspectRatio="none"
      >
        <path d="M0 5H600M0 52H600M0 100H600" className="grid" />
        <path
          d={path}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="row">
        <small>{stamp(start)}</small>
        <small>{stamp(end)}</small>
      </div>
    </Panel>
  );
}
function Trends({ at, users = false }: { at: number; users?: boolean }) {
  const [days, range] = useState(users ? 365 : 1);
  const daily = useList<Daily>(
    days === 365 ? "page=daily" : "",
    Math.floor(at / 60000),
  );
  const series = useList<Sample>(
    days === 365 ? "" : "page=system&days=" + days,
    Math.floor(at / 60000),
  );
  const fields = users
    ? (["daily", "weekly", "monthly", "registrations"] as const)
    : (["cpu", "ram", "stale", "failures"] as const);
  return (
    <>
      <div className="row">
        <h2>{users ? "Activity trends" : "Performance"}</h2>
        {!users && (
          <div className="choices">
            {[1, 7, 30, 365].map((n) => (
              <button
                key={n}
                aria-pressed={days === n}
                onClick={() => range(n)}
              >
                {n === 365 ? "12 months" : n + "d"}
              </button>
            ))}
          </div>
        )}
      </div>
      {daily.status ?? series.status}
      <div className="charts">
        {days === 365
          ? daily.rows &&
            fields.map((key) => (
              <Chart
                key={key}
                title={
                  {
                    daily: "Daily active",
                    weekly: "Weekly active",
                    monthly: "Monthly active",
                    registrations: "Registrations",
                    cpu: "CPU",
                    ram: "Memory",
                    stale: "Peak stale markets",
                    failures: "Failed sends",
                  }[key]
                }
                unit={["cpu", "ram"].includes(key) ? "%" : ""}
                points={[...daily.rows!]
                  .reverse()
                  .map((x) => ({ at: x.day, value: x.totals[key] }))}
                gap={90000000}
              />
            ))
          : series.rows &&
            (["cpu", "ram", "analysis", "stale"] as const).map((key) => (
              <Chart
                key={key}
                title={
                  {
                    cpu: "CPU",
                    ram: "Memory",
                    analysis: "Analysis duration",
                    stale: "Peak stale markets",
                  }[key]
                }
                unit={key === "analysis" ? " ms" : key === "stale" ? "" : "%"}
                points={series.rows!.map((x) => ({
                  at: x.bucket,
                  value: x[key],
                }))}
                gap={(days === 1 ? 600 : days === 7 ? 3600 : 21600) * 1100}
              />
            ))}
      </div>
    </>
  );
}
function Markets({
  data,
  compact,
  search,
  offset,
  stale,
}: {
  data: Summary;
  compact: boolean;
  search: string;
  offset: number;
  stale: boolean;
}) {
  const [selected, select] = useState("");
  const history = useList<History>(
    selected ? "page=market&q=" + encodeURIComponent(selected) : "",
    data.now,
  );
  const markets = (data.sample?.markets ?? [])
    .filter((m) => m.symbol.includes(search.toUpperCase().replace("/", "")))
    .sort(
      (a, b) =>
        Number(a.running) - Number(b.running) ||
        a.symbol.localeCompare(b.symbol),
    );
  const show = markets.slice(offset, offset + (compact ? 5 : 25));
  return (
    <>
      <Panel
        title={"Market health · " + markets.length}
        action={
          compact ? (
            <a href="#Markets">
              All markets <ArrowRight size={15} />
            </a>
          ) : null
        }
      >
        <Table
          labels={[
            "Market",
            "Price feed",
            "Analysis",
            "Last price",
            "Last analysis",
          ]}
          rows={show.map((m) => [
            <button className="link" onClick={() => select(m.symbol)}>
              {m.symbol}
            </button>,
            <Badge
              text={stale ? "Unknown" : m.fresh ? m.source : "Unavailable"}
            />,
            <>
              <Badge
                text={
                  stale
                    ? "Unknown"
                    : m.running
                      ? "Running"
                      : m.stage === "Starting"
                        ? "Starting"
                        : "Paused"
                }
              />{" "}
              {m.frame
                ? m.frame + " history"
                : m.running
                  ? ""
                  : m.failure
                    ? m.failure + " failed"
                    : m.stage}
            </>,
            age(m.priceAt, data.now),
            age(m.analysisAt, data.now),
          ])}
        />
      </Panel>
      {selected && (
        <Panel
          title={selected + " · recent observations"}
          action={<button onClick={() => select("")}>Close</button>}
        >
          {history.status ?? (
            <Table
              labels={[
                "Observed",
                "Source",
                "Stage",
                "Timeframe",
                "Last stream quote",
                "Last REST price",
              ]}
              rows={(history.rows ?? []).map(({ sampled, status: m }) => [
                stamp(sampled),
                m.source,
                m.failure ? m.failure + " failed" : m.stage,
                m.frame || "—",
                stamp(m.quoteAt),
                stamp(m.restAt),
              ])}
            />
          )}
        </Panel>
      )}
    </>
  );
}
function System({ s, at }: { s?: Reading; at: number }) {
  const m = s?.metrics;
  return (
    <>
      {m && (
        <>
          <Tiles
            values={[
              [
                "CPU capacity",
                num(m.cpuPct, "%"),
                <Badge text={resourceLevel(m.cpuPct)} />,
              ],
              [
                "Memory capacity",
                num(m.memoryPct, "%"),
                <Badge text={resourceLevel(m.memoryPct)} />,
              ],
              [
                "Database size",
                num(m.db, " MiB"),
                "Checked " + age(m.dbAt, at),
              ],
              ["Process uptime", span(m.uptime * 1000)],
            ]}
          />
          <Panel title="Last sample">
            <Table
              labels={["Resource", "Value", "Resource", "Value"]}
              rows={[
                [
                  "Process CPU",
                  num(m.cpu, "%"),
                  "Process memory",
                  num(m.ram, " MiB"),
                ],
                [
                  "Memory limit",
                  num(m.memoryLimit, " MiB"),
                  "Queued events",
                  num(m.queue),
                ],
                [
                  "Queue storage",
                  num(m.queueMiB, " MiB"),
                  "Oldest event",
                  m.oldest ? age(m.oldest, at) : "None",
                ],
                [
                  "Last acknowledgment",
                  age(m.acknowledged, at),
                  "Database checked",
                  stamp(m.dbAt),
                ],
                [
                  "REST requests",
                  num(m.calls),
                  "Market data",
                  num(m.mb, " MiB"),
                ],
                [
                  "Rate limits",
                  num(m.limited),
                  "WebSocket",
                  m.stream ? "Connected" : "Disconnected",
                ],
                ["Markets tracked", m.tracked, "Stale markets", m.stale],
                [
                  "Last analysis",
                  num(m.analysisMs, " ms"),
                  "History gaps",
                  m.gaps,
                ],
                ["Failed alerts", m.failed, "Last sample", stamp(s?.at)],
              ]}
            />
            <p className="muted">
              Traffic and error counters reset when Chita restarts. Process CPU
              measures usage relative to one core.
            </p>
          </Panel>
        </>
      )}
      <Trends at={at} />
    </>
  );
}
export function Dashboard({
  data,
  page,
  stale,
  initial,
}: {
  data: Summary;
  page: Page;
  stale: boolean;
  initial: string;
}) {
  const [offset, setOffset] = useState(0),
    [q, setQ] = useState(initial);
  const { users: u, telegram: t, sample: s, now } = data;
  const market = page === "Markets";
  const searchable = !["Overview", "System"].includes(page);
  const { rows, status } = useList<User | Send | Incident>(
    searchable && !market
      ? "page=" +
          page.toLowerCase() +
          "&offset=" +
          offset +
          "&q=" +
          encodeURIComponent(q)
      : "",
    now,
  );
  const shown = rows?.slice(0, 25) ?? [];
  const next = market
    ? (s?.markets.filter((m) =>
        m.symbol.includes(q.toUpperCase().replace("/", "")),
      ).length ?? 0) >
      offset + 25
    : (rows?.length ?? 0) > 25;
  const m = s?.metrics;
  const issue = s?.markets.find(
    (x) => data.incidents[0]?.condition === "Pair " + x.symbol,
  );
  return (
    <>
      {page === "Overview" && (
        <>
          {data.incidents.length ? (
            <div className="banner warning">
              <TriangleAlert />
              <div>
                <strong>
                  {issue?.frame
                    ? issue.symbol +
                      " · " +
                      issue.frame +
                      " candle history unavailable"
                    : data.incidents[0].condition + " · incident open"}
                </strong>
                <p>
                  {issue?.fresh && !issue.running
                    ? "Prices are current. Analysis paused. "
                    : ""}
                  Started {age(data.incidents[0].opened, now)}.{" "}
                  {data.incidents.length > 1
                    ? "Additional incidents need attention."
                    : ""}
                </p>
              </div>
              <a href="#Incidents">View incidents →</a>
            </div>
          ) : (
            !stale &&
            s &&
            (s.metrics.stale ||
            [s.metrics.cpuPct, s.metrics.memoryPct].some(
              (n) => n !== null && n >= 70,
            ) ? (
              <div className="banner warning">
                <TriangleAlert />
                Readings need attention. No sustained incident yet.
                <a href={s.metrics.stale ? "#Markets" : "#System"}>Review →</a>
              </div>
            ) : (
              <div className="banner clear">
                <CheckCircle2 />
                No open incidents
              </div>
            ))
          )}
          {m && s && (
            <Tiles
              values={[
                [
                  "Fresh prices",
                  s.markets.filter((x) => x.fresh).length + " / " + m.tracked,
                  <a href="#Markets">Market coverage →</a>,
                ],
                [
                  "Analysis running",
                  s.markets.filter((x) => x.running).length + " / " + m.tracked,
                  m.stale ? m.stale + " stale" : "No stale markets",
                ],
                [
                  "Telegram polling",
                  m.polling,
                  <a href="#Telegram">
                    {t.failed} {t.failed === 1 ? "failure" : "failures"} in 24h
                    →
                  </a>,
                ],
                [
                  "Container CPU",
                  num(m.cpuPct, "%"),
                  <a href="#System">Memory {num(m.memoryPct, "%")} →</a>,
                ],
              ]}
            />
          )}
          <Markets data={data} compact search="" offset={0} stale={stale} />
        </>
      )}
      {page === "System" && <System s={s} at={now} />}
      {page === "Telegram" && (
        <Tiles
          values={[
            ["Bot polling", m?.polling ?? "Unknown"],
            ["Accepted · 24h", t.accepted, "Last " + age(t.last, now)],
            ["Failed · 24h", t.failed],
            ["Skipped · 24h", t.skipped],
          ]}
        />
      )}
      {page === "Users" && (
        <>
          <Tiles
            values={[
              ["Registered", u.total, u.linked + " linked to Telegram"],
              ["Online", stale ? "Unknown" : s?.online.length],
              ["Active · 5 min", u.active],
              [
                "Today",
                u.daily,
                "7 days · " + u.weekly + "   /   30 days · " + u.monthly,
              ],
            ]}
          />
          <p className="muted">
            Activity uses Tehran calendar days. Counts may be partial. Detailed
            samples available since {stamp(data.since)}.
          </p>
        </>
      )}
      {searchable && (
        <label className="search">
          <Search size={17} />
          <input
            aria-label={"Search " + page}
            value={q}
            placeholder={
              market
                ? "Filter by market"
                : page === "Incidents"
                  ? "Filter by condition"
                  : "Search username or account ID"
            }
            onChange={(e) => {
              setQ(e.target.value);
              setOffset(0);
            }}
          />
        </label>
      )}
      {market ? (
        <Markets
          data={data}
          compact={false}
          search={q}
          offset={offset}
          stale={stale}
        />
      ) : (
        status
      )}
      {page === "Users" && rows && (
        <Panel title="Accounts">
          <Table
            labels={[
              "Username",
              "Registered",
              "Last active",
              "Connection",
              "Telegram",
              "Failures · 30d",
              "Last failure",
            ]}
            rows={(shown as User[]).map((x) => [
              x.username || "#" + x.uid,
              stamp(x.registered),
              stamp(x.active),
              <Badge
                text={
                  stale
                    ? "Unknown"
                    : s?.online.includes(x.uid)
                      ? "Online"
                      : "Away"
                }
              />,
              x.linked ? "Linked" : "Unlinked",
              <a href={"#Telegram/id:" + x.uid}>{x.failures} →</a>,
              stamp(x.last),
            ])}
          />
        </Panel>
      )}
      {page === "Telegram" && rows && (
        <Panel title="Alert delivery">
          <Table
            labels={["Time", "Account", "API result"]}
            rows={(shown as Send[]).map((x) => [
              stamp(x.sent),
              <a href={"#Users/id:" + x.uid}>{x.username ?? "#" + x.uid}</a>,
              <Badge text={x.result} />,
            ])}
          />
          <p className="muted">
            Accepted means Telegram accepted the request. Read status is
            unavailable.
          </p>
        </Panel>
      )}
      {page === "Incidents" && rows && (
        <Panel title="Incident history">
          <Table
            labels={[
              "Condition",
              "Status",
              "Started",
              "Resolved",
              "Duration",
              "Admin notice",
            ]}
            rows={(shown as Incident[]).map((x) => [
              x.condition.startsWith("Pair ") ? (
                <a href={"#Markets/" + x.condition.slice(5)}>{x.condition}</a>
              ) : (
                x.condition
              ),
              <Badge text={x.ended ? "Resolved" : "Open"} />,
              stamp(x.opened),
              stamp(x.ended),
              span(
                (x.ended ? Date.parse(x.ended) : now) - Date.parse(x.opened),
              ),
              x.sent
                ? "Sent"
                : x.attempts === null
                  ? "—"
                  : x.attempts
                    ? "Retry pending"
                    : "Pending",
            ])}
          />
        </Panel>
      )}
      {searchable && (next || offset > 0) && (
        <div className="pager">
          <button disabled={!offset} onClick={() => setOffset(offset - 25)}>
            Previous
          </button>
          Page {1 + offset / 25}
          <button disabled={!next} onClick={() => setOffset(offset + 25)}>
            Next
          </button>
        </div>
      )}
      {page === "Users" && <Trends at={now} users />}
    </>
  );
}
