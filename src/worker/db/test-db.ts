/// <reference types="node" />
// Test-only: an in-memory SQLite database (Node's built-in node:sqlite) with every
// migration in ./migrations applied, behind the same Drizzle API the Worker uses on D1.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { is } from "drizzle-orm";
import { SQLiteRaw } from "drizzle-orm/sqlite-core/query-builders/raw";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import type { Db } from ".";
import * as schema from "./schema";

const MIGRATIONS = join(import.meta.dirname, "../../../migrations");

export function createTestDb(): Db {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  // D1's own limits, so a query that only works on stock SQLite fails here too.
  sqlite.limits.compoundSelect = 5;
  sqlite.limits.variableNumber = 100;
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql"));
  for (const file of files.sort()) sqlite.exec(readFileSync(join(MIGRATIONS, file), "utf8"));

  const run = (sql: string, params: unknown[], method: "run" | "all" | "values" | "get") => {
    const stmt = sqlite.prepare(sql);
    const args = params as SQLInputValue[];
    if (method === "run") {
      stmt.run(...args);
      return { rows: [] };
    }
    stmt.setReturnArrays(true);
    // drizzle treats `rows: undefined` as "no row".
    if (method === "get") return { rows: stmt.get(...args) as unknown as unknown[] };
    return { rows: stmt.all(...args) as unknown as unknown[][] };
  };

  const db = drizzle(
    async (sql, params, method) => run(sql, params, method),
    // Like D1's batch: every statement or none.
    async (queries) => {
      sqlite.exec("BEGIN");
      try {
        const results = queries.map((q) => run(q.sql, q.params, q.method));
        sqlite.exec("COMMIT");
        return results;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
    { schema },
  );
  // D1's batch binds each item's prepared statement, which `db.run(sql…)` does not have: it
  // fails there ("reading 'bind'") while this proxy would run it. Refuse it here the same way.
  const batch = db.batch.bind(db);
  db.batch = ((queries: Parameters<typeof batch>[0]) => {
    if (queries.some((q) => is(q, SQLiteRaw))) {
      return Promise.reject(new TypeError("db.run(sql) cannot be batched on D1: use a query builder"));
    }
    return batch(queries);
  }) as unknown as typeof batch;
  return db;
}
