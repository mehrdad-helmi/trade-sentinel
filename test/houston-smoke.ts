import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
const ns = "houston-check-" + randomBytes(6).toString("hex");
const db = ns + "-postgres",
  h = ns + "-houston",
  c = ns + "-chita";
const gen = () => randomBytes(32).toString("hex");
const env: NodeJS.ProcessEnv = {
  ...process.env,
  POSTGRES_PASSWORD: gen(),
  HOUSTON_KEY: gen(),
  HOUSTON_STAGING_TOKEN: gen(),
  HOUSTON_STAGING_URL: "http://houston:3281/v1/staging",
  HOUSTON_INGEST_TOKEN: gen(),
  HOUSTON_SOURCE: "https://chita.pro",
  HOUSTON_ORIGIN: "https://houston.chita.pro",
  PUBLIC_ORIGIN: "https://chita.pro",
  HOUSTON_INGEST: "http://houston:3281/v1/diagnostics",
};
const chitaPassword = gen(),
  houstonPassword = gen();
env.DATABASE_URL =
  "postgresql://chita:" + chitaPassword + "@postgres:5432/chita";
env.HOUSTON_DATABASE_URL =
  "postgresql://houston:" + houstonPassword + "@postgres:5432/houston";
function docker(...args: string[]) {
  return execFileSync("docker", args, {
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
const sql = (d: string, q: string) =>
  docker(
    "exec",
    db,
    "psql",
    "-U",
    "postgres",
    "-d",
    d,
    "-At",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    q,
  );
const containers: string[] = [];
function run(
  name: string,
  alias: string,
  image: string,
  vars: string[],
  more: string[] = [],
) {
  const id = docker(
    "run",
    "--name",
    name,
    "--network",
    ns,
    "--network-alias",
    alias,
    "-d",
    ...more,
    ...vars.flatMap((x) => ["-e", x]),
    image,
  );
  containers.push(id);
}
async function ready(container: string, cmd: string[]) {
  for (let i = 0; i < 20; i++) {
    try {
      docker("exec", container, ...cmd);
      return;
    } catch {}
    await wait(1000);
  }
  throw Error("Timed out waiting for " + container);
}
// The internal network isolates the test from exchanges and Telegram. No host ports are published.
docker("network", "create", "--internal", ns);
try {
  run(db, "postgres", "postgres:17-alpine", ["POSTGRES_PASSWORD"]);
  await ready(db, ["pg_isready", "-h", "127.0.0.1", "-U", "postgres"]);
  for (const [name, password] of [
    ["chita", chitaPassword],
    ["chita_staging", gen()],
    ["houston", houstonPassword],
  ]) {
    if (name === "chita_staging")
      env.STAGE_DATABASE_URL =
        "postgresql://chita_staging:" +
        password +
        "@postgres:5432/chita_staging";
    execFileSync(
      "docker",
      ["exec", "-i", db, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1"],
      {
        env,
        stdio: ["pipe", "ignore", "pipe"],
        input:
          "CREATE ROLE " +
          name +
          " LOGIN PASSWORD '" +
          password +
          "'; CREATE DATABASE " +
          name +
          " OWNER " +
          name +
          "; REVOKE ALL ON DATABASE " +
          name +
          " FROM PUBLIC;",
      },
    );
  }
  if (
    sql(
      "postgres",
      "SELECT has_database_privilege('houston','chita','CONNECT') OR has_database_privilege('chita','houston','CONNECT')",
    ) !== "f"
  )
    throw Error("Database isolation failed");
  run(
    h,
    "houston",
    "houston:local-check",
    [
      "HOUSTON_SOURCE",
      "HOUSTON_STAGING_TOKEN",
      "HOUSTON_INGEST_TOKEN",
      "HOUSTON_KEY",
      "HOUSTON_DATABASE_URL",
      "HOUSTON_ORIGIN",
    ],
    ["--memory=384m", "--cpus=0.5", "--read-only"],
  );
  await ready(h, ["node", "src/houston/healthcheck.ts"]);
  console.log("Houston health OK");
  run(
    c,
    "sentinel",
    "chita:houston-check",
    ["DATABASE_URL", "HOUSTON_INGEST_TOKEN", "HOUSTON_INGEST", "PUBLIC_ORIGIN"],
    ["--memory=768m", "--read-only"],
  );
  await ready(c, ["node", "src/healthcheck.ts"]);
  console.log("Chita health OK");
  env.PUBLIC_ORIGIN = "https://staging.chita.pro";
  env.DATABASE_URL = env.STAGE_DATABASE_URL;
  run(
    ns + "-stage",
    "stage",
    "chita:houston-check",
    [
      "DATABASE_URL",
      "PUBLIC_ORIGIN",
      "HOUSTON_STAGING_TOKEN",
      "HOUSTON_STAGING_URL",
    ],
    ["--memory=512m", "--cpus=0.5", "--read-only"],
  );
  await ready(ns + "-stage", ["node", "src/healthcheck.ts"]);
  sql("chita_staging", "INSERT INTO users(username) VALUES('isolated')");

  sql("chita", "INSERT INTO users(username) VALUES('smoke')");
  await wait(13000);
  console.log(
    "Houston metrics",
    sql(
      "houston",
      "select metrics from readings order by sampled desc limit 1",
    ),
  );
  if (
    !Number(sql("houston", "select count(*) from readings")) ||
    !Number(sql("houston", "select count(*) from accounts"))
  )
    throw Error("Missing metrics or account");
  if (
    sql(
      "houston",
      "SELECT count(distinct service) FROM service_readings WHERE service IN ('staging','houston','postgres')",
    ) !== "3" ||
    sql(
      "houston",
      "SELECT count(*) FROM accounts WHERE username='isolated'",
    ) !== "0" ||
    sql("chita_staging", "SELECT count(*) FROM diagnostic_queue") !== "0"
  )
    throw Error("Staging reporting or isolation failed");
  console.log("Service samples OK, staging account isolated");
  docker("stop", h);
  sql("chita", "INSERT INTO users(username) VALUES('during_gap')");
  await ready(c, ["node", "src/healthcheck.ts"]);
  if (!Number(sql("chita", "select count(*) from diagnostic_queue")))
    throw Error("event missing");
  docker("start", h);
  await ready(h, ["node", "src/houston/healthcheck.ts"]);
  await wait(13000);
  if (
    sql(
      "houston",
      "select count(*) from accounts where username='during_gap'",
    ) !== "1"
  )
    throw Error("Replay failed");
  docker("stop", c);
  await ready(h, ["node", "src/houston/healthcheck.ts"]);
  console.log("Replay, independent stops OK");
  for (const d of ["houston", "chita"]) {
    docker(
      "exec",
      db,
      "pg_dump",
      "-U",
      "postgres",
      "-Fc",
      "-f",
      "/tmp/" + d + ".dump",
      d,
    );
    sql("postgres", "CREATE DATABASE restored_" + d);
    docker(
      "exec",
      db,
      "pg_restore",
      "-U",
      "postgres",
      "--no-owner",
      "--no-acl",
      "--single-transaction",
      "-d",
      "restored_" + d,
      "/tmp/" + d + ".dump",
    );
    const table = d === "houston" ? "accounts" : "users";
    const count = sql("restored_" + d, "select count(*) from " + table);
    if (count !== "2")
      throw Error("Unexpected account count after restore for " + d);
    console.log("Restored", d, count);
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : "Docker check failed");
  for (const name of [h, c])
    try {
      console.log(
        execFileSync("docker", ["logs", "--tail", "10", name], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "inherit"],
        }),
      );
    } catch {}
  process.exitCode = 1;
} finally {
  for (const id of containers.reverse()) docker("rm", "-f", "-v", id);
  docker("network", "rm", ns);
}
