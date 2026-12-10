import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scriptedCharacters } from "../../shared/scripted-characters";
import { linkedoutProfiles, players, scriptedCharacters as scriptedRows } from "../db/schema";
import { createTestDb } from "../db/test-db";
import { scriptedSeedStatements } from "./scripted-seed";

async function seed(db: ReturnType<typeof createTestDb>) {
  for (const s of scriptedSeedStatements()) await db.run(sql.raw(s));
}

describe("scriptedSeedStatements", () => {
  it("creates a Player, a LinkedOut profile and a flag row per character", async () => {
    const db = createTestDb();
    await seed(db);
    const n = scriptedCharacters.length;
    expect(await db.select().from(players)).toHaveLength(n);
    expect(await db.select().from(linkedoutProfiles)).toHaveLength(n);
    const flags = await db.select().from(scriptedRows);
    expect(flags).toHaveLength(n);
    expect(flags.every((f) => f.retiredAt === null)).toBe(true);
    const first = scriptedCharacters[0];
    const row = await db.select().from(players).limit(1);
    expect(row[0]?.id).toBe(first?.playerId);
  });

  it("is idempotent: running again adds nothing and keeps a retirement", async () => {
    const db = createTestDb();
    await seed(db);
    await db.run(sql`update scripted_characters set retired_at = 5 where character_id = ${scriptedCharacters[0]?.id}`);
    await seed(db);
    expect(await db.select().from(players)).toHaveLength(scriptedCharacters.length);
    expect(await db.select().from(scriptedRows)).toHaveLength(scriptedCharacters.length);
    const retired = await db.select().from(scriptedRows);
    expect(retired.filter((r) => r.retiredAt !== null)).toHaveLength(1);
  });

  it("quotes names safely", () => {
    const statements = scriptedSeedStatements([
      { ...(scriptedCharacters[0] as (typeof scriptedCharacters)[number]), name: "Ria D'Souza" },
    ]);
    expect(statements[0]).toContain("'Ria D''Souza'");
  });
});
