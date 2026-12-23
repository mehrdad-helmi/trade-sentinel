import { monitorHouston } from "./services.ts";
import { Database } from "../database.ts";
import { applications } from "./app.ts";
import { maintain } from "./store.ts";
import { notifier } from "./notify.ts";

const env = process.env;
if (Boolean(env.HOUSTON_TELEGRAM_CHAT) !== Boolean(env.HOUSTON_TELEGRAM_TOKEN))
  throw Error("Configure both Houston Telegram settings");
const db = new Database(env.HOUSTON_DATABASE_URL, "public", 3);
await db.initialize(["houston/001.sql", "houston/002.sql", "houston/003.sql"]);
const { app, receiver } = await applications(db, {
  origin: env.HOUSTON_ORIGIN ?? "http://127.0.0.1:3280",
  source: env.HOUSTON_SOURCE || "local",
  key: env.HOUSTON_KEY ?? "",
  stagingToken: env.HOUSTON_STAGING_TOKEN,
  token: env.HOUSTON_INGEST_TOKEN ?? "",
});
const host = env.HOST ?? "127.0.0.1";
await receiver.listen(3281, host);
await app.listen(3280, host);
const notify = notifier(
  db,
  env.HOUSTON_TELEGRAM_TOKEN,
  env.HOUSTON_TELEGRAM_CHAT,
);
const interval = (fn: () => Promise<void>, ms: number) => {
  const run = () =>
    void fn().catch(() => console.warn("Houston background task failed"));
  run();
  return setInterval(run, ms);
};
const timers = [
  interval(monitorHouston(db), 10000),
  interval(notify, 10000),
  interval(() => maintain(db), 300000),
];
async function stop() {
  timers.forEach(clearInterval);
  await Promise.all([receiver.close(), app.close()]);
  await db.close();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
