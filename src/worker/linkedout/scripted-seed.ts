import { WORLD_EPOCH_REAL_MS } from "../../shared/clock";
import { type PlacedCharacter, scriptedCharacters } from "../../shared/scripted-characters";

/** SQL string literal: single quotes doubled. */
function lit(value: string | number | null): string {
  if (value === null) return "NULL";
  return typeof value === "number" ? String(value) : `'${value.replaceAll("'", "''")}'`;
}

/**
 * The SQL that creates every Scripted Character's Player, LinkedOut profile and flag row.
 * Safe to run any number of times: each statement is an upsert that changes nothing (and so
 * writes nothing) when the row is already up to date, and `retired_at` is never touched.
 *
 * Players get the World Clock epoch as their creation time, so the SQL is the same on every run.
 */
export function scriptedSeedStatements(characters: readonly PlacedCharacter[] = scriptedCharacters): string[] {
  return characters.flatMap((c) => {
    const values = JSON.stringify(c.headline.values);
    return [
      `INSERT INTO players (id, name, avatar_url, created_at) VALUES (${lit(c.playerId)}, ${lit(c.name)}, NULL, ${WORLD_EPOCH_REAL_MS}) ON CONFLICT (id) DO UPDATE SET name = excluded.name WHERE players.name IS NOT excluded.name`,
      `INSERT INTO linkedout_profiles (player_id, headline_template_id, headline_values, updated_at) VALUES (${lit(c.playerId)}, ${lit(c.headline.templateId)}, ${lit(values)}, ${WORLD_EPOCH_REAL_MS}) ON CONFLICT (player_id) DO UPDATE SET headline_template_id = excluded.headline_template_id, headline_values = excluded.headline_values WHERE linkedout_profiles.headline_template_id IS NOT excluded.headline_template_id OR linkedout_profiles.headline_values IS NOT excluded.headline_values`,
      `INSERT INTO scripted_characters (player_id, character_id, retired_at) VALUES (${lit(c.playerId)}, ${lit(c.id)}, NULL) ON CONFLICT (player_id) DO NOTHING`,
    ];
  });
}

export function scriptedSeedSql(characters?: readonly PlacedCharacter[]): string {
  return `${scriptedSeedStatements(characters).join(";\n")};\n`;
}
