import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { players } from "./auth";

/**
 * Marks a Player row as a Scripted Character (ADR 0001): the world stays honest because
 * every profile can say so. A separate table, not a column on `players`, so the hot Player
 * table is untouched and a character's extra facts live next to the flag.
 *
 * The character's name, Company, Level and posting persona stay in `data/scripted-characters/`;
 * `character_id` is the key into it. `retired_at` is set when a real Player has replaced
 * them (see data/scripted-characters/README.md): they stop posting and being suggested, and
 * keep their old Posts and Connections.
 */
export const scriptedCharacters = sqliteTable("scripted_characters", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => players.id, { onDelete: "cascade" }),
  characterId: text("character_id").notNull().unique(),
  retiredAt: integer("retired_at", { mode: "timestamp_ms" }),
});

export type ScriptedCharacterRow = typeof scriptedCharacters.$inferSelect;
