import delight from "../../data/scripted-characters/delight.json";
import infosus from "../../data/scripted-characters/infosus.json";
import macrosoft from "../../data/scripted-characters/macrosoft.json";
import toggle from "../../data/scripted-characters/toggle.json";
import zomatoe from "../../data/scripted-characters/zomatoe.json";
import { type ScriptedCharacter, scriptedCompanySchema } from "./schema/scripted";

/** A Scripted Character with their Company and the id of their Player row. */
export type PlacedCharacter = ScriptedCharacter & { companyId: string; playerId: string };

/** The Player id of a Scripted Character. Players use random ids, so this prefix never collides. */
export function scriptedPlayerId(characterId: string): string {
  return `scripted-${characterId}`;
}

/**
 * Every Scripted Character in `data/scripted-characters/`, validated. The files are listed by
 * hand (not a glob) so the seed script can load this under plain Node too; a test fails if a
 * file in the folder is missing here.
 */
export const scriptedCharacters: PlacedCharacter[] = [delight, infosus, macrosoft, toggle, zomatoe]
  .map((file) => scriptedCompanySchema.parse(file))
  .flatMap((c) => c.characters.map((ch) => ({ ...ch, companyId: c.companyId, playerId: scriptedPlayerId(ch.id) })));

const byId = new Map(scriptedCharacters.map((c) => [c.id, c]));

export function scriptedCharacter(characterId: string): PlacedCharacter | undefined {
  return byId.get(characterId);
}

const byPlayerId = new Map(scriptedCharacters.map((c) => [c.playerId, c]));

/** The character behind a Player id, or undefined for a real Player. */
export function scriptedCharacterOf(playerId: string): PlacedCharacter | undefined {
  return byPlayerId.get(playerId);
}

export function isScriptedPlayerId(playerId: string): boolean {
  return byPlayerId.has(playerId);
}
