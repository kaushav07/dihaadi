import { defineConfig } from "drizzle-kit";

// D1 is SQLite. drizzle-kit only generates SQL here; `cf d1 migrations apply` runs it
// (see CONTRIBUTING.md), so no database credentials are needed.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/worker/db/schema/index.ts",
  out: "./migrations",
});
