import { z } from "zod";
const timestamp = z.number().int().nonnegative().max(8640000000000000);
const uid = z.number().int().positive();
const market = z.strictObject({
  symbol: z.string().regex(/^[A-Z0-9_]{2,40}$/),
  priceAt: timestamp,
  analysisAt: timestamp,
  quoteAt: timestamp,
  restAt: timestamp,
  source: z.enum(["Live", "REST", "Unavailable"]),
  stage: z.enum([
    "Starting",
    "History",
    "Analysis",
    "Saving",
    "Running",
    "Offline",
  ]),
  failure: z.enum(["History", "Analysis", "Saving", "Feed"]).optional(),
  frame: z.enum(["", "5m", "15m", "1h", "4h", "1d"]),
  fresh: z.boolean(),
  running: z.boolean(),
});
const system = z.strictObject({
  cpu: z.number(),
  ram: z.number(),
  db: z.number(),
  dbAt: timestamp,
  cpuPct: z.number().nullable(),
  memoryPct: z.number().nullable(),
  memoryLimit: z.number().nullable(),
  uptime: z.number(),
});
export const metrics = system.extend({
  queueMiB: z.number(),
  oldest: timestamp.nullable(),
  acknowledged: timestamp.nullable(),
  calls: z.number(),
  mb: z.number(),
  limited: z.number(),
  stream: z.number(),
  tracked: z.number(),
  stale: z.number(),
  analysisMs: z.number(),
  gaps: z.number(),
  failed: z.number(),
  polling: z.enum(["Disabled", "Waiting", "Connected", "Failed"]),
  queue: z.number(),
});
export type SystemMetrics = z.infer<typeof system>;
export type HoustonMetrics = SystemMetrics & {
  open: number;
  pending: number;
  connections: number;
  latencyMs: number;
  incoming: number | null;
};
export const stagingSample = z.strictObject({
  at: timestamp,
  metrics,
});
export type StagingSample = z.infer<typeof stagingSample>;
const counter = z.number().nonnegative();
const container = z.strictObject({
  state: z.enum([
    "healthy",
    "starting",
    "unhealthy",
    "unknown",
    "restarting",
    "paused",
    "created",
    "removing",
    "missing",
    "exited",
    "dead",
  ]),
  restarts: counter.optional(),
  started: z.string().datetime().optional(),
  cores: counter.optional(),
  cpuPct: counter.optional(),
  memory: counter.optional(),
  cap: counter.nullable().optional(),
  rx: counter.optional(),
  tx: counter.optional(),
  reads: counter.optional(),
  writes: counter.optional(),
  tasks: counter.optional(),
});
const hostMetrics = z.strictObject({
  cores: counter,
  cpuPct: counter.nullable(),
  memoryPct: counter,
  memory: counter,
  available: counter,
  disk: counter,
  diskPct: counter,
  free: counter,
  load: counter,
  uptime: counter,
  swap: counter,
  swapUsed: counter,
});
export const snapshot = z.strictObject({
  system: hostMetrics.optional(),
  at: timestamp,
  rows: z.strictObject({
    production: container,
    staging: container,
    houston: container,
    postgres: container,
  }),
});
export type Snapshot = z.infer<typeof snapshot>;
export type Service = keyof Snapshot["rows"];
export type DatabaseStats = {
  name: "chita" | "chita_staging" | "houston";
  connections: number;
  commits: number;
  rollbacks: number;
  hits: number;
  reads: number;
  deadlocks: number;
  temp: number;
  reset: string | null;
};
export type PostgresMetrics = {
  cpuPct: number | null;
  memoryPct: number | null;
  latencyMs: number;
  connections: number;
  limit: number;
  databases: DatabaseStats[];
  snapshot: Snapshot | null;
};
export type ServiceSamples = {
  host?: { at: number; metrics: z.infer<typeof hostMetrics> };
  postgres?: { at: number; metrics: PostgresMetrics };
  staging?: StagingSample;
  houston?: { at: number; metrics: HoustonMetrics };
};
export const reading = z.strictObject({
  at: timestamp,
  metrics,
  markets: z.array(market).max(5000),
  online: z.array(uid).max(50000),
});
const payload = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("account"),
    uid,
    username: z.string().max(128),
    registered: timestamp.nullable(),
    linked: z.boolean(),
    active: timestamp.nullable(),
  }),
  z.strictObject({ type: z.literal("removed"), uid }),
  z.strictObject({ type: z.literal("activity"), uid }),
  z.strictObject({
    type: z.literal("send"),
    uid,
    result: z.enum(["Accepted", "Failed", "Skipped"]),
  }),
  z.strictObject({
    type: z.literal("incident"),
    key: z
      .string()
      .regex(
        /^(CPU|Memory|Market feeds|Analysis engine|Telegram delivery|Pair [A-Z0-9_]{2,40})$/,
      ),
    opened: timestamp,
    ended: timestamp.nullable(),
    notify: z.boolean(),
  }),
]);
export const packet = z.strictObject({
  version: z.literal(1),
  source: z.string().min(1).max(256),
  events: z
    .array(
      z.strictObject({
        id: z.uuid(),
        seq: z.string().regex(/^[1-9][0-9]{0,18}$/),
        at: timestamp,
        data: payload,
      }),
    )
    .max(100),
  sample: reading.optional(),
  more: z.boolean(),
});
export type Packet = z.infer<typeof packet>;
export type Reading = z.infer<typeof reading>;
export type Market = z.infer<typeof market>;
export type EventData = z.infer<typeof payload>;
export type Transition = Extract<EventData, { type: "incident" }>;
