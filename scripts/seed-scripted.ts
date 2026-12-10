// Seeds the Scripted Characters (data/scripted-characters/) into D1.
//
//   npm run db:seed:local                 seed the local D1 (after `npm run db:migrate:local`)
//   npm run db:seed:scripted              print the SQL
//   npm run db:seed:scripted -- --remote <database-id>
//                                         seed a deployed D1 (needs `cf` signed in)
//
// Safe to run again: it only writes rows that are missing or changed. See
// data/scripted-characters/README.md.
import { spawnSync } from "node:child_process";
import { scriptedSeedSql } from "../src/worker/linkedout/scripted-seed";

/** The placeholder id in cloudflare.config.ts, used by local dev. */
const LOCAL_DATABASE_ID = "00000000-0000-4000-8000-000000000000";

const args = process.argv.slice(2);
const sql = scriptedSeedSql();

function run(extra: string[]): void {
  // `cf d1 raw` runs the statements as one batch and, with --local, works on the local D1.
  const result = spawnSync("npx", ["cf", "d1", "raw", ...extra, "--sql", sql], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  if (result.status !== 0) {
    console.error("Seeding failed. Locally, run `npm run db:migrate:local` first.");
    process.exit(result.status ?? 1);
  }
  console.log("Seeded the Scripted Characters.");
}

if (args.includes("--local")) {
  run([LOCAL_DATABASE_ID, "--local"]);
} else if (args[0] === "--remote") {
  const id = args[1];
  if (!id || id === LOCAL_DATABASE_ID) {
    console.error("Usage: npm run db:seed:scripted -- --remote <database-id>");
    process.exit(1);
  }
  run([id]);
} else {
  process.stdout.write(sql);
}
