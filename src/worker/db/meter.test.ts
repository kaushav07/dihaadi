import { describe, expect, it } from "vitest";
import { meterD1, newUsage } from "./meter";

type FakeResult = { results: unknown[]; meta: { rows_read: number; rows_written: number } };

/** A fake D1 where every statement returns the given meta. */
function fakeD1(meta: FakeResult["meta"]) {
  const executed: string[] = [];
  const statement = (sql: string) => {
    const stmt = {
      bind: () => stmt,
      run: async (): Promise<FakeResult> => {
        executed.push(`run ${sql}`);
        return { results: [], meta };
      },
      all: async (): Promise<FakeResult> => {
        executed.push(`all ${sql}`);
        return { results: [{ id: 1 }], meta };
      },
      raw: async () => {
        executed.push(`raw ${sql}`);
        return [[1]];
      },
    };
    return stmt;
  };
  const db = {
    prepare: statement,
    batch: async (stmts: unknown[]): Promise<FakeResult[]> => stmts.map(() => ({ results: [], meta })),
  };
  return { db: db as unknown as D1Database, executed };
}

describe("meterD1", () => {
  it("sums rows read and written across queries", async () => {
    const { db } = fakeD1({ rows_read: 40, rows_written: 2 });
    const usage = newUsage();
    const metered = meterD1(db, usage);

    await metered.prepare("select * from a").bind(1).all();
    await metered.prepare("insert into a values (1)").run();

    expect(usage).toEqual({ rowsRead: 80, rowsWritten: 4, queries: 2 });
  });

  it("sums every statement in a batch, using the real statements", async () => {
    const { db } = fakeD1({ rows_read: 5, rows_written: 1 });
    const usage = newUsage();
    const metered = meterD1(db, usage);

    await metered.batch([metered.prepare("insert into a values (1)"), metered.prepare("insert into a values (2)")]);

    expect(usage).toEqual({ rowsRead: 10, rowsWritten: 2, queries: 2 });
  });

  it("counts first() and still returns the row", async () => {
    const { db } = fakeD1({ rows_read: 3, rows_written: 0 });
    const usage = newUsage();

    const row = await meterD1(db, usage).prepare("select id from a limit 1").first<{ id: number }>();

    expect(row).toEqual({ id: 1 });
    expect(usage.rowsRead).toBe(3);
  });

  it("measures Drizzle's raw() selects by re-running them with all()", async () => {
    const { db, executed } = fakeD1({ rows_read: 7, rows_written: 0 });
    const usage = newUsage();

    const rows = await meterD1(db, usage).prepare("select id from a").raw();

    expect(rows).toEqual([[1]]);
    expect(usage).toEqual({ rowsRead: 7, rowsWritten: 0, queries: 1 });
    expect(executed).toEqual(["raw select id from a", "all select id from a"]);
  });

  it("does not repeat raw() writes; it counts returned rows as written", async () => {
    const { db, executed } = fakeD1({ rows_read: 0, rows_written: 99 });
    const usage = newUsage();

    await meterD1(db, usage).prepare("insert into a values (1) returning id").raw();

    expect(usage).toEqual({ rowsRead: 0, rowsWritten: 1, queries: 1 });
    expect(executed).toEqual(["raw insert into a values (1) returning id"]);
  });
});
