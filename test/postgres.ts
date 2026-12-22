import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "pg";

export default async function setup() {
  if (process.env.TEST_DATABASE_URL) return;
  const password = randomBytes(24).toString("hex");
  const docker = (...args: string[]) =>
    execFileSync("docker", args, {
      encoding: "utf8",
      env: { ...process.env, POSTGRES_PASSWORD: password },
      stdio: ["ignore", "pipe", "inherit"],
    }).trim();
  const id = docker(
    "run",
    "--rm",
    "-d",
    "-e",
    "POSTGRES_PASSWORD",
    "-p",
    "127.0.0.1::5432",
    "postgres:17-alpine",
  );
  const stop = () => {
    docker("rm", "-f", id);
  };
  try {
    const port = docker("port", id, "5432/tcp").split(":").at(-1);
    const url =
      "postgresql://postgres:" + password + "@127.0.0.1:" + port + "/postgres";
    for (let i = 0; i < 80; i++) {
      const client = new Client({
        connectionString: url,
        connectionTimeoutMillis: 1000,
      });
      try {
        await client.connect();
        await client.end();
        process.env.TEST_DATABASE_URL = url;
        return stop;
      } catch {
        await client.end().catch(() => {});
        await delay(250);
      }
    }
    throw Error("Test PostgreSQL did not start");
  } catch (error) {
    stop();
    throw error;
  }
}
