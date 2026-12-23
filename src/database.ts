import { AsyncLocalStorage } from "node:async_hooks";
import { readFile } from "node:fs/promises";
import { Pool, type PoolClient, type QueryResultRow } from "pg";

export class Database {
  private pool: Pool;
  private scope = new AsyncLocalStorage<PoolClient>();
  constructor(url: string | undefined, schema = "public", max = 5) {
    if (!url) throw Error("DATABASE_URL is required");
    if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw Error("Invalid schema");
    this.pool = new Pool({
      connectionString: url,
      max,
      connectionTimeoutMillis: 5000,
      options:
        "-c search_path=" +
        schema +
        " -c statement_timeout=15000 -c idle_in_transaction_session_timeout=15000",
    });
    this.pool.on("error", () => console.warn("PostgreSQL connection lost"));
  }
  query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    ...values: unknown[]
  ) {
    return (this.scope.getStore() ?? this.pool).query<T>(sql, values);
  }
  async all<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    ...values: unknown[]
  ) {
    return (await this.query<T>(sql, ...values)).rows;
  }
  async one<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    ...values: unknown[]
  ): Promise<T | undefined> {
    return (await this.all<T>(sql, ...values))[0];
  }
  // Nested repository calls participate in the caller's transaction.
  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    if (this.scope.getStore()) return fn();
    const client = await this.pool.connect();
    let discard = false;
    try {
      await client.query("BEGIN");
      const result = await this.scope.run(client, fn);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        discard = true;
      }
      throw error;
    } finally {
      client.release(discard);
    }
  }
  async initialize(files = ["001.sql", "002.sql"]) {
    await this.transaction(async () => {
      await this.query("SELECT pg_advisory_xact_lock(753662304)");
      const target = files[0].startsWith("houston/")
        ? "administrator"
        : "users";
      const other = target === "users" ? "administrator" : "users";
      if ((await this.one("SELECT to_regclass($1) existing", other))?.existing)
        throw Error("Wrong database for " + target + " migrations");
      await this.query(
        "CREATE TABLE IF NOT EXISTS schema_versions(version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
      );
      for (const [i, file] of files.entries()) {
        if (
          await this.one(
            "SELECT 1 FROM schema_versions WHERE version=$1",
            i + 1,
          )
        )
          continue;
        await this.query(
          await readFile(new URL(file, import.meta.url), "utf8"),
        );
        await this.query(
          "INSERT INTO schema_versions(version) VALUES($1)",
          i + 1,
        );
      }
    });
  }
  close() {
    return this.pool.end();
  }
}
