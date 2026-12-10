import type { BatchItem } from "drizzle-orm/batch";
import type { Db } from ".";

type Batchable = { batch: (queries: [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]) => Promise<unknown> };

/**
 * Runs write queries as one batch: one round trip, one query against D1's per-invocation
 * limit, and all-or-nothing (docs/free-tier-budget.md). D1 and the in-memory test database
 * both support `batch`; the shared `Db` type just does not say so.
 */
export async function runBatch(db: Db, queries: BatchItem<"sqlite">[]): Promise<void> {
  const [first, ...rest] = queries;
  if (!first) return;
  await (db as unknown as Batchable).batch([first, ...rest]);
}
