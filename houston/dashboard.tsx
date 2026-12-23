import { useState } from "react";
import { ArrowRight, TriangleAlert, CheckCircle2, Search } from "lucide-react";
import type { Reading, Market, ServiceSamples } from "../src/houston/contract";
import { System } from "./system";
import {
  num,
  age,
  span,
  stamp,
  Tiles,
  Panel,
  Table,
  Badge,
  Trends,
  useList,
} from "./display";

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
type History = { sampled: string; status: Market };
export type Summary = {
  now: number;
  sample?: Reading;
  services: ServiceSamples;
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
                <a href={s.metrics.stale ? "#Markets" : "#System/production"}>
                  Review →
                </a>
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
                  <a href="#System/production">
                    Memory {num(m.memoryPct, "%")} →
                  </a>,
                ],
              ]}
            />
          )}
          <Markets data={data} compact search="" offset={0} stale={stale} />
        </>
      )}
      {page === "System" && (
        <System
          sample={s}
          services={data.services}
          now={now}
          initial={initial}
        />
      )}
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
