// D1 usage meter. Drizzle's D1 driver throws away the `meta` object D1 returns with every
// query, so we decorate the D1Database binding itself and read `meta.rows_read` /
// `meta.rows_written` from the results. Only used in development (see app.ts); production
// never wraps the binding, so it pays nothing.

/** Rows one request has used so far. */
export type D1Usage = { rowsRead: number; rowsWritten: number; queries: number };

/** Warn in development when a single request goes over these. Tune freely. */
export const D1_WARN_ROWS_READ = 1_000;
export const D1_WARN_ROWS_WRITTEN = 10;

export function newUsage(): D1Usage {
  return { rowsRead: 0, rowsWritten: 0, queries: 0 };
}

type Meta = { rows_read?: number; rows_written?: number } | undefined;

function add(usage: D1Usage, meta: Meta) {
  usage.queries += 1;
  usage.rowsRead += meta?.rows_read ?? 0;
  usage.rowsWritten += meta?.rows_written ?? 0;
}

// Reads that Drizzle runs through raw(), which returns no meta. We repeat them with all()
// just to learn the row count (harmless for SELECTs, and this only runs in development).
const READ_ONLY_SQL = /^\s*(select|with|pragma)\b/i;

export function meterD1(db: D1Database, usage: D1Usage): D1Database {
  const originals = new WeakMap<object, D1PreparedStatement>();

  const wrap = (stmt: D1PreparedStatement, sql: string): D1PreparedStatement => {
    const proxy: D1PreparedStatement = new Proxy(stmt, {
      get(target, prop) {
        switch (prop) {
          case "bind":
            return (...values: unknown[]) => wrap(target.bind(...values), sql);
          case "run":
            return async () => {
              const result = await target.run();
              add(usage, result.meta);
              return result;
            };
          case "all":
            return async () => {
              const result = await target.all();
              add(usage, result.meta);
              return result;
            };
          case "first":
            return async (column?: string) => {
              const { results, meta } = await target.all();
              add(usage, meta);
              const row = results[0] as Record<string, unknown> | undefined;
              return column === undefined ? (row ?? null) : (row?.[column] ?? null);
            };
          case "raw":
            return async (options?: { columnNames?: boolean }) => {
              const rows = await target.raw(options as { columnNames: true });
              if (READ_ONLY_SQL.test(sql)) {
                add(usage, (await target.all()).meta);
              } else {
                // Writes with RETURNING: D1 hides the count, so at least the returned rows were written.
                usage.queries += 1;
                usage.rowsWritten += rows.length;
              }
              return rows;
            };
          default: {
            const value = Reflect.get(target, prop, target);
            return typeof value === "function" ? value.bind(target) : value;
          }
        }
      },
    });
    originals.set(proxy, stmt);
    return proxy;
  };

  return new Proxy(db, {
    get(target, prop) {
      switch (prop) {
        case "prepare":
          return (sql: string) => wrap(target.prepare(sql), sql);
        case "batch":
          return async (statements: D1PreparedStatement[]) => {
            const results = await target.batch(statements.map((s) => originals.get(s) ?? s));
            for (const result of results) add(usage, result.meta);
            return results;
          };
        default: {
          const value = Reflect.get(target, prop, target);
          return typeof value === "function" ? value.bind(target) : value;
        }
      }
    },
  });
}
