/// <reference types="node" />
// Test-only: an in-memory SQLite database (Node's built-in node:sqlite) with every
// migration in ./migrations applied, behind the same Drizzle API the Worker uses on D1.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import type { Db } from ".";
import * as schema from "./schema";

const MIGRATIONS = join(import.meta.dirname, "../../../migrations");

export function createTestDb(): Db {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql"));
  for (const file of files.sort()) sqlite.exec(readFileSync(join(MIGRATIONS, file), "utf8"));

  const exec = (sql: string, params: unknown[], method: "run" | "all" | "values" | "get") => {
    const stmt = sqlite.prepare(sql);
    const args = params as SQLInputValue[];
    if (method === "run") {
      stmt.run(...args);
      return { rows: [] as unknown[] };
    }
    stmt.setReturnArrays(true);
    // drizzle treats `rows: undefined` as "no row".
    if (method === "get") return { rows: stmt.get(...args) as unknown as unknown[] };
    return { rows: stmt.all(...args) as unknown as unknown[][] };
  };

  return drizzle(
    async (sql, params, method) => exec(sql, params, method),
    // Like D1's batch: one transaction, rolled back if any statement throws. It runs
    // synchronously, so nothing else can interleave, as on D1.
    async (queries) => {
      sqlite.exec("BEGIN");
      try {
        const results = queries.map((q) => exec(q.sql, q.params, q.method));
        sqlite.exec("COMMIT");
        return results;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    },
    { schema },
  );
}
