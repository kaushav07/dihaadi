import type { BatchItem } from "drizzle-orm/batch";
import { drizzle } from "drizzle-orm/d1";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import * as schema from "./schema";

/**
 * Any async SQLite database with our schema. Production uses D1; tests use an
 * in-memory SQLite database with the same migrations, so queries are tested for real.
 */
export type Db = BaseSQLiteDatabase<"async", unknown, typeof schema> & {
  /** Runs the statements in order in one transaction: all of them apply or none do. */
  batch(queries: readonly [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]): Promise<readonly unknown[]>;
};

export function getDb(d1: D1Database): Db {
  return drizzle(d1, { schema });
}

export { schema };
