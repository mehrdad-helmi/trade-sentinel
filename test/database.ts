import { randomUUID } from "node:crypto";
import { onTestFinished } from "vitest";
import { Database } from "../src/database.ts";

export async function testDatabase(files?: string[]) {
  const url = process.env.TEST_DATABASE_URL;
  if (!url)
    throw Error("Set TEST_DATABASE_URL to a disposable PostgreSQL instance");
  const schema = "test_" + randomUUID().replaceAll("-", "");
  const db = new Database(url, schema);
  await db.query("CREATE SCHEMA " + schema);
  onTestFinished(async () => {
    try {
      await db.query("DROP SCHEMA " + schema + " CASCADE");
    } finally {
      await db.close();
    }
  });
  await db.initialize(files);
  return db;
}
