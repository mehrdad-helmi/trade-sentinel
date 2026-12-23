import {
  monitorHouston,
  recordService,
  serviceHistory,
} from "../src/houston/services.ts";
import { publishStaging } from "../src/houston/publisher.ts";
import { snapshot } from "../src/houston/contract.ts";
import { it, expect, onTestFinished, vi } from "vitest";
import { randomUUID, randomBytes } from "node:crypto";
import { testDatabase } from "./database.ts";
import { applications } from "../src/houston/app.ts";
import { adminAccess, authenticator, token } from "../src/houston/auth.ts";
import { details, ingest, maintain, overview } from "../src/houston/store.ts";
import {
  changeHealth,
  deliverBatch,
  presence,
} from "../src/houston/publisher.ts";
import { initialState, evaluate, delivery } from "../src/houston/conditions.ts";
import { notifier } from "../src/houston/notify.ts";
import {
  packet,
  type Packet,
  type Reading,
  type EventData,
} from "../src/houston/contract.ts";
const data = (at = Date.now()): Reading => ({
  at,
  online: [1],
  markets: [
    {
      symbol: "BTCUSDT",
      source: "Live",
      priceAt: at,
      analysisAt: at,
      restAt: 0,
      quoteAt: at,
      stage: "Running",
      frame: "",
      fresh: true,
      running: true,
    },
  ],
  metrics: {
    cpu: 12,
    ram: 80,
    db: 29,
    calls: 10,
    mb: 22,
    limited: 0,
    stream: 1,
    tracked: 1,
    stale: 0,
    analysisMs: 11,
    gaps: 0,
    failed: 0,
    cpuPct: 54,
    memoryPct: 36,
    memoryLimit: 768,
    uptime: 75,
    polling: "Connected",
    queue: 0,
    queueMiB: 0,
    dbAt: at,
    oldest: null,
    acknowledged: null,
  },
});
const houston = () =>
  testDatabase(["houston/001.sql", "houston/002.sql", "houston/003.sql"]);
let sequence = 0;
function event(data: EventData, at = Date.now()) {
  return { id: randomUUID(), seq: String(++sequence), data, at };
}
it("requires sustained failures and recoveries with no missing samples", () => {
  const state = initialState(),
    s = data(1000);
  const tick = (i: number) => {
    s.at = 1000 + i * 10000;
    return evaluate(state, s);
  };
  s.metrics.memoryPct = 85;
  for (let i = 0; i < 30; i++) expect(tick(i)).toEqual([]);
  expect(tick(30)[0].key).toBe("Memory");
  s.metrics.memoryPct = 75;
  expect(tick(31)).toEqual([]);
  s.metrics.memoryPct = 74;
  for (let i = 32; i < 44; i++) expect(tick(i)).toEqual([]);
  expect(tick(44)[0].ended).toBe(s.at);
  s.markets[0].running = false;
  for (let i = 45; i < 57; i++) expect(tick(i)).toEqual([]);
  expect(tick(57)[0].key).toBe("Analysis engine");
  s.markets[0].running = true;
  for (let i = 58; i < 64; i++) expect(tick(i)).toEqual([]);
  expect(tick(64)[0].ended).toBe(s.at);
  s.markets[0].fresh = false;
  tick(65);
  expect(tick(75)).toEqual([]);
  for (let i = 76; i <= 80; i++) tick(i);
  expect(tick(81)[0].key).toBe("Market feeds");
});
it("counts rejected Telegram sends separately from skipped notices", () => {
  const state = initialState();
  expect(delivery(state, 1, "Failed")).toBeUndefined();
  delivery(state, 2, "Skipped");
  delivery(state, 3, "Failed");
  expect(delivery(state, 4, "Failed")?.key).toBe("Telegram delivery");
  expect(delivery(state, 5, "Failed")).toBeUndefined();
  expect(delivery(state, 6, "Accepted")?.ended).toBe(6);
});
it("replays a 15 minute gap once, skips obsolete alerts and maintains aggregates", async () => {
  const db = await houston(),
    now = Date.now(),
    opened = now - 900000;
  const outage: EventData = {
    type: "incident",
    key: "Pair ETHUSDT",
    opened,
    ended: null,
    notify: true,
  };
  const batch: Packet = {
    version: 1,
    source: "local",
    sample: data(now),
    more: false,
    events: [
      event({
        type: "account",
        uid: 1,
        username: "example",
        registered: null,
        active: null,
        linked: true,
      }),
      event({ type: "activity", uid: 1 }),
      event({ type: "activity", uid: 1 }),
      event({ type: "send", uid: 1, result: "Failed" }),
      event(outage),
      event({ ...outage, ended: now - 60000 }),
    ],
  };
  expect(
    packet.safeParse({ ...batch, sample: { ...batch.sample, chat: "invalid" } })
      .success,
  ).toBe(false);
  await ingest(db, batch);
  await ingest(db, batch);
  await ingest(db, { ...batch, sample: data(now - 1000000), events: [] });
  await maintain(db);
  await maintain(db);
  const result = await overview(db);
  expect(result.incidents).toHaveLength(0);
  expect(result.users?.daily).toBe(1);
  expect(result.sample?.at).toBe(now);
  expect(result.telegram?.failed).toBe(1);
  for (const [page, q] of [
    ["users", "exam"],
    ["incidents", "pair"],
    ["telegram", "Failed"],
    ["market", "BTCUSDT"],
  ])
    expect(await details(db, page, q, 0, 1)).toHaveLength(1);
  for (const page of ["system", "daily"])
    expect((await details(db, page, "", 0, 1)).length).toBeGreaterThan(0);
  const send = vi.fn(async () => Response.json({ ok: true }));
  vi.stubGlobal("fetch", send);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const alert = notifier(db, "fake", "1");
  await alert();
  expect(send).not.toHaveBeenCalled();
  await ingest(db, { ...batch, events: [event({ ...outage, opened: now })] });
  await alert();
  await alert();
  expect(send).toHaveBeenCalledTimes(1);
  await ingest(db, {
    ...batch,
    events: [event({ ...outage, opened: now, ended: now + 60000 })],
  });
  await alert();
  expect(send).toHaveBeenCalledTimes(2);
});
it("queues only diagnostic fields and retains them until acknowledged", async () => {
  const db = await testDatabase();
  await db.initialize();
  await changeHealth(db, () => []);
  await db.query(
    "INSERT INTO users(username,chat) VALUES ('sample','private')",
  );
  await presence(db, 1);
  await presence(db, 1);
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", send);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  await expect(deliverBatch(db, "http://invalid", "test")).rejects.toThrow();
  await deliverBatch(db, "http://invalid", "test");
  const body = String(send.mock.calls[0][1]?.body);
  expect(body).toEqual(send.mock.calls[1][1]?.body);
  expect(body).not.toContain("private");
  expect(packet.parse(JSON.parse(body)).events).toHaveLength(2);
  expect(await db.all("SELECT * FROM diagnostic_queue")).toHaveLength(0);
});
it("isolates private ingestion and enforces a single administrator, TOTP and single-use recovery", async () => {
  const db = await houston(),
    key = randomBytes(32).toString("hex"),
    secret = token(),
    origin = "https://houston.example";
  const auth = adminAccess(db, key),
    username = "operator",
    password = token(),
    otp = authenticator(username);
  const codes = await auth.provision(
    username,
    password,
    otp.secret.base32,
    otp.generate({ timestamp: Date.now() - 30000 }),
  );
  await expect(
    auth.provision(username, password, otp.secret.base32, otp.generate()),
  ).rejects.toThrow();
  const stage = token();
  const dispatch = vi
    .fn<typeof import("../src/houston/control.ts").control>()
    .mockResolvedValue("completed");
  const { app, receiver } = await applications(db, {
    stagingToken: stage,
    dispatch,
    origin,
    key,
    token: secret,
    staticFiles: false,
  });
  onTestFinished(async () => {
    await app.close();
    await receiver.close();
  });
  await app.init();
  await receiver.init();
  const api = app.getHttpAdapter().getInstance(),
    priv = receiver.getHttpAdapter().getInstance();
  const headers = { host: "houston.example", origin, "x-houston": "1" };
  expect(
    (
      await api.inject({
        url: "/api/overview",
        headers: { ...headers, cookie: "chita=" + token() },
      })
    ).statusCode,
  ).toBe(401);
  const req = {
    method: "POST" as const,
    url: "/v1/diagnostics",
    headers,
    payload: {
      version: 1,
      source: "local",
      sample: data(),
      events: [],
      more: false,
    },
  };
  expect((await api.inject(req)).statusCode).toBe(404);
  expect((await priv.inject(req)).statusCode).toBe(401);
  expect(
    (
      await priv.inject({
        ...req,
        headers: { authorization: "Bearer " + secret },
      })
    ).statusCode,
  ).toBe(204);
  expect(
    (
      await priv.inject({
        ...req,
        payload: { ...req.payload, source: "https://other.example" },
        headers: { authorization: "Bearer " + secret },
      })
    ).statusCode,
  ).toBe(400);
  const sample = data();
  const upload = async (key: string, payload: object, path = "/v1/staging") =>
    (
      await priv.inject({
        method: "POST",
        url: path,
        payload,
        headers: { authorization: "Bearer " + key },
      })
    ).statusCode;
  const safe = { at: sample.at, metrics: sample.metrics };
  expect(await upload(stage, req.payload, "/v1/diagnostics")).toBe(401);
  expect(await upload(secret, safe)).toBe(401);
  expect(await upload(stage, sample)).toBe(400);
  expect(
    await upload(stage, {
      ...safe,
      metrics: { ...safe.metrics, username: "should-not-cross" },
    }),
  ).toBe(400);
  expect(await upload(stage, { ...safe, at: 1 })).toBe(400);
  expect(await upload(stage, safe)).toBe(204);
  expect(await upload(stage, safe)).toBe(204);
  expect((await overview(db)).services.staging).toEqual(safe);
  expect(await db.all("SELECT * FROM service_readings")).toHaveLength(1);
  const login = {
    method: "POST" as const,
    url: "/api/login",
    headers,
    payload: { username, password, code: otp.generate() },
  };
  expect(
    (
      await api.inject({
        ...login,
        headers: { ...headers, origin: "https://other.example" },
      })
    ).statusCode,
  ).toBe(403);
  const result = await api.inject(login);
  expect(result.statusCode).toBe(200);
  expect((await api.inject(login)).statusCode).toBe(401);
  const cookie = String(result.headers["set-cookie"]).split(";")[0];
  const read = () =>
    api.inject({ url: "/api/overview", headers: { ...headers, cookie } });
  expect((await read()).statusCode).toBe(200);
  for (const params of [
    "service=staging&page=users",
    "service=staging&page=system&database=chita",
    "service=unknown&page=daily",
  ]) {
    expect(
      (
        await api.inject({
          url: "/api/details?" + params,
          headers: { ...headers, cookie },
        })
      ).statusCode,
    ).toBe(400);
  }
  const change = {
    method: "POST" as const,
    url: "/api/control",
    headers: { ...headers, cookie },
    payload: {
      service: "staging",
      action: "stop",
      started: new Date().toISOString(),
    },
  };
  expect((await api.inject({ ...change, headers })).statusCode).toBe(401);
  expect(
    (
      await api.inject({
        ...change,
        headers: { ...headers, cookie, origin: "https://other.example" },
      })
    ).statusCode,
  ).toBe(403);
  const submit = async (fields: object) =>
    (await api.inject({ ...change, payload: { ...change.payload, ...fields } }))
      .statusCode;
  for (const invalid of [
    { service: "houston" },
    { service: "postgres" },
    { action: "delete" },
    { args: ["anything"] },
    { started: "yesterday" },
  ])
    expect(await submit(invalid)).toBe(400);
  expect(await submit({ service: "production" })).toBe(403);
  expect(
    await submit({ service: "production", code: login.payload.code }),
  ).toBe(403);
  expect(dispatch).not.toHaveBeenCalled();
  const code = otp.generate({ timestamp: Date.now() + 30000 });
  expect(await submit({ service: "production", code })).toBe(204);
  expect(dispatch).toHaveBeenCalledWith({
    ...change.payload,
    service: "production",
  });
  expect(await submit({ service: "production", action: "restart", code })).toBe(
    403,
  );
  for (const action of ["stop", "resume", "restart"])
    expect(await submit({ action })).toBe(204);
  dispatch.mockResolvedValueOnce("conflict");
  expect(await submit({ action: "resume", service: "production" })).toBe(409);
  expect(await submit({})).toBe(429);
  const started = await Promise.all([
    auth.begin(username, password, codes[0]),
    auth.begin(username, password, codes[0]),
  ]);
  expect(started.filter(Boolean)).toHaveLength(1);
  const { ticket, seed } = started.find(Boolean)!;
  expect(
    await auth.finish(ticket, authenticator(username, seed).generate()),
  ).toHaveLength(10);
  expect((await read()).statusCode).toBe(401);
  expect(await auth.begin(username, password, codes[1])).toBeUndefined();
});

it("keeps a partial market incident separate and does not resolve on a price alone", () => {
  const state = initialState(),
    s = data();
  const broken = {
    ...s.markets[0],
    symbol: "ETHUSDT",
    stage: "Offline" as const,
    running: false,
  };
  s.markets.push(broken);
  const run = (n: number) => evaluate(state, { ...s, at: s.at + n * 10000 });
  for (let i = 0; i < 30; i++) expect(run(i)).toEqual([]);
  expect(run(30)).toMatchObject([
    { key: "Pair ETHUSDT", notify: true, ended: null },
  ]);
  expect(run(31)).toEqual([]);
  broken.running = true;
  for (let i = 32; i < 38; i++) expect(run(i)).toEqual([]);
  expect(run(38)[0].ended).toBe(s.at + 380000);
});
it("keeps the long-term summaries and expires raw measurements", async () => {
  const db = await houston();
  const sample = data(Date.now() - 32 * 86400000);
  await ingest(db, {
    version: 1,
    source: "local",
    sample,
    more: false,
    events: [event({ type: "activity", uid: 10 }, sample.at)],
  });
  await db.query(
    "INSERT INTO daily VALUES (current_date-33,'{}'),(current_date-400,'{}')",
  );
  await maintain(db);
  expect(await db.all("SELECT * FROM readings")).toHaveLength(0);
  expect(await db.all("SELECT * FROM market_history")).toHaveLength(0);
  const rows = await details(db, "daily", "", 0, 1);
  expect(rows).toHaveLength(2);
  expect(rows[0].totals).toMatchObject({ samples: 1, daily: 1, monthly: 1 });
});
it("will not commit a diagnostic event after the source transaction rolls back", async () => {
  const db = await testDatabase();
  await changeHealth(db, () => []);
  await expect(
    db.transaction(async () => {
      await db.query("INSERT INTO users(username) VALUES('rollback')");
      throw Error("rollback");
    }),
  ).rejects.toThrow("rollback");
  expect(await db.all("SELECT * FROM diagnostic_queue")).toHaveLength(0);
});
it("does not send during replay and retries Telegram failures without duplicate delivery", async () => {
  const db = await houston(),
    notify = notifier(db, "demo", "demo");
  const send = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(Error("timeout"))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  vi.stubGlobal("fetch", send);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  await ingest(db, {
    version: 1,
    source: "local",
    sample: data(),
    more: true,
    events: [
      event({
        type: "incident",
        key: "CPU",
        opened: Date.now(),
        ended: null,
        notify: true,
      }),
    ],
  });
  await notify();
  expect(send).not.toHaveBeenCalled();
  await ingest(db, { version: 1, source: "local", more: false, events: [] });
  await notify();
  await notify();
  expect(send).toHaveBeenCalledTimes(1);
  await db.query("UPDATE notices SET due=now()");
  await notify();
  await notify();
  expect(send).toHaveBeenCalledTimes(2);
});

it("rejects an accidental cross-service migration", async () => {
  const db = await testDatabase();
  await expect(
    db.initialize(["houston/001.sql", "houston/002.sql", "houston/003.sql"]),
  ).rejects.toThrow("Wrong database");
  const other = await houston();
  await expect(other.initialize()).rejects.toThrow("Wrong database");
});

it("retains open incidents and account removals when publishing is disabled", async () => {
  const db = await testDatabase();
  await changeHealth(db, (state) => {
    state.timers.Memory = { since: 1, opened: 1, notified: true };
    return [];
  });
  await db.query("INSERT INTO users(username) VALUES('first')");
  await db.query("UPDATE diagnostic_state SET enabled=false WHERE enabled");
  await db.query("UPDATE users SET username='changed'");
  await db.query("DELETE FROM users");
  await changeHealth(db, (state) => {
    expect(state.timers.Memory.opened).toBe(1);
    return [];
  });
  await db.query("INSERT INTO users(username) VALUES('second')");
  const events = await db.all(
    "SELECT payload->>'type' AS kind FROM diagnostic_queue ORDER BY seq",
  );
  expect(events.map((e) => e.kind)).toEqual(["account", "removed", "account"]);
});

it("sends no account IDs, individual market readings or events from staging", async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", send);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const sample = data();
  await publishStaging("http://invalid/v1/staging", "token", sample);
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toEqual({
    at: sample.at,
    metrics: sample.metrics,
  });
});
it("keeps stage, production, Houston, server and individual database histories isolated", async () => {
  const db = await houston(),
    prod = data(),
    stage = data();
  stage.metrics.cpuPct = 22;
  const row = { state: "healthy", cpuPct: 13, memory: 100, cap: 400 };
  const host = snapshot.parse({
    at: Date.now(),
    system: {
      cores: 2,
      cpuPct: 9,
      memoryPct: 50,
      memory: 1000,
      available: 500,
      disk: 2000,
      diskPct: 40,
      free: 1200,
      load: 0.3,
      uptime: 123,
      swap: 0,
      swapUsed: 0,
    },
    rows: { staging: row, production: row, houston: row, postgres: row },
  });
  await ingest(db, {
    version: 1,
    source: "local",
    more: false,
    sample: prod,
    events: [],
  });
  await recordService(db, "staging", { at: stage.at, metrics: stage.metrics });
  await monitorHouston(db, async () => host)();
  const result = await overview(db);
  expect(result.services.host?.metrics).toEqual(host.system);
  expect(result.services.postgres?.metrics).toMatchObject({
    cpuPct: 13,
    memoryPct: 25,
  });
  expect(result.services.houston?.metrics.incoming).toBeCloseTo(prod.at);
  expect(result.sample?.metrics.cpuPct).toBe(54);
  expect(result.services.staging?.metrics.cpuPct).toBe(22);
  await db.query(
    "INSERT INTO service_readings VALUES ('db-chita_staging',now(),$1)",
    { size: 67, hits: 97, connections: 4 },
  );
  await maintain(db);
  await maintain(db);
  expect((await serviceHistory(db, "host", 365))[0].totals).toMatchObject({
    cpu: 9,
    ram: 50,
    disk: 40,
    load: 0.3,
  });
  for (const n of [1, 7, 30]) {
    expect((await serviceHistory(db, "host", n))[0]).toMatchObject({
      cpu: 9,
      ram: 50,
      disk: 40,
      load: 0.3,
    });
    expect((await serviceHistory(db, "staging", n))[0].cpu).toBe(22);
    expect((await serviceHistory(db, "postgres", n))[0].cpu).toBe(13);
    expect(
      (await serviceHistory(db, "postgres", n, "chita_staging"))[0].size,
    ).toBe(67);
  }
  expect((await serviceHistory(db, "staging", 365))[0].totals).toMatchObject({
    samples: 1,
    cpu: 22,
  });
  expect(
    (await serviceHistory(db, "postgres", 365, "chita_staging"))[0].totals
      .connections,
  ).toBe(4);
});
it("aggregates old service readings before expiring them and allows an unavailable host sampler", async () => {
  const db = await houston();
  await recordService(db, "staging", {
    at: Date.now() - 32 * 86400000,
    metrics: data().metrics,
  });
  await monitorHouston(db, async () => null)();
  await maintain(db);
  expect((await overview(db)).services.postgres?.metrics.cpuPct).toBeNull();
  expect((await overview(db)).services.staging).toBeUndefined();
  expect(await serviceHistory(db, "staging", 365)).toHaveLength(1);
});
