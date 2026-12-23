import { useState, useEffect, type ReactNode } from "react";
import { request } from "./access";
import type { Service, DatabaseStats } from "../src/houston/contract";
export const num = (n: number | null | undefined, unit = "") =>
  n == null
    ? "Unknown"
    : n.toLocaleString("en", { maximumFractionDigits: 1 }) + unit;
export const stamp = (time: number | string | null | undefined) =>
  time
    ? new Date(time).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
export function span(ms: number) {
  const n = Math.max(0, Math.floor(ms / 1000));
  return n < 60
    ? n + "s"
    : n < 3600
      ? Math.floor(n / 60) + "m " + (n % 60) + "s"
      : n < 86400
        ? Math.floor(n / 3600) + "h " + Math.floor((n % 3600) / 60) + "m"
        : Math.floor(n / 86400) + "d";
}
export function age(time: string | number | null, now: number) {
  return time ? span(now - Number(new Date(time))) + " ago" : "Unknown";
}
export function Tiles({
  values,
}: {
  values: [string, ReactNode, ReactNode?][];
}) {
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
export function Panel({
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
export function Table({
  labels,
  rows,
}: {
  labels: string[];
  rows: ReactNode[][];
}) {
  return rows.length ? (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {labels.map((key, i) => (
              <th key={i}>{key}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={j} data-label={labels[j]}>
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
export function Badge({ text }: { text: string }) {
  const tone = [
    "Critical",
    "Failed",
    "Offline",
    "Paused",
    "Unavailable",
    "Missing",
    "Unhealthy",
    "Stale",
    "Stopped",
    "Dead",
    "Restarting",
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
export function useList<T>(path: string, at: number) {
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
const measures = {
  cpu: ["CPU", "%"],
  disk: ["Root disk", "%"],
  load: ["1-minute load", ""],
  ram: ["Memory", "%"],
  analysis: ["Analysis duration", " ms"],
  stale: ["Peak stale markets", ""],
  failures: ["Failed sends", ""],
  latency: ["Houston query time", " ms"],
  pending: ["Peak pending notifications", ""],
  connections: ["Peak connections", ""],
  daily: ["Daily active", ""],
  weekly: ["Weekly active", ""],
  monthly: ["Monthly active", ""],
  registrations: ["Registrations", ""],
  hits: ["Buffer cache hit rate", "%"],
  size: ["Database size", " MiB"],
  commits: ["Committed transactions", ""],
};
type Field = keyof typeof measures;
type Values = Partial<Record<Field, number | null>>;
export function Trends({
  at,
  users = false,
  service = "production",
  database,
}: {
  at: number;
  users?: boolean;
  service?: Service | "host";
  database?: DatabaseStats["name"];
}) {
  const [days, range] = useState(users ? 365 : 1);
  const query =
    (days === 365 ? "page=daily" : "page=system&days=" + days) +
    "&service=" +
    service +
    (database ? "&database=" + database : "");
  const { rows, status } = useList<
    { day?: string; bucket?: string; totals?: Values } & Values
  >(query, Math.floor(at / 60000));
  const fields: Field[] = users
    ? ["daily", "weekly", "monthly", "registrations"]
    : database
      ? ["connections", "size", "hits", "commits"]
      : service === "host"
        ? ["cpu", "ram", "disk", "load"]
        : service === "houston"
          ? ["cpu", "ram", "latency", "pending"]
          : service === "postgres"
            ? ["cpu", "ram", "connections", "latency"]
            : days === 365 && service === "production"
              ? ["cpu", "ram", "stale", "failures"]
              : ["cpu", "ram", "analysis", "stale"];
  const points = days === 365 ? [...(rows ?? [])].reverse() : (rows ?? []);
  return (
    <>
      <div className="row">
        <h2>
          {users
            ? "Activity trends"
            : (database ??
                (service === "host"
                  ? "VPS"
                  : service === "postgres"
                    ? "PostgreSQL"
                    : service[0].toUpperCase() + service.slice(1))) + " trends"}
        </h2>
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
      {status ?? (
        <div className="charts">
          {fields.map((k) => (
            <Chart
              key={k}
              title={measures[k][0]}
              unit={measures[k][1]}
              points={points.map((x) => ({
                at: x.day ?? x.bucket!,
                value: (x.totals ?? x)[k] ?? null,
              }))}
              gap={
                days === 365
                  ? 90000000
                  : (days === 1 ? 600 : days === 7 ? 3600 : 21600) * 1100
              }
            />
          ))}
        </div>
      )}
      {database && (
        <p className="muted">
          Transactions and cache hit rates are cumulative since the last
          statistics reset.
        </p>
      )}
    </>
  );
}
