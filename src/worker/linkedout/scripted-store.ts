import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { companies } from "../../shared/companies";
import { renderHeadline } from "../../shared/linkedout";
import type { CharacterKind } from "../../shared/schema/scripted";
import { type PlacedCharacter, scriptedCharacter, scriptedCharacterOf } from "../../shared/scripted-characters";
import type { Db } from "../db";
import { connections, scriptedCharacters } from "../db/schema";
import { pairKey } from "./network-store";

export const SUGGESTIONS_LIMIT = 10;

/** What a profile or a list shows about a Scripted Character, from data (nothing is read from D1). */
export type ScriptedInfo = { companyId: string; companyName: string; title: string; kind: CharacterKind };

/** Company, title and kind for a Scripted Character's Player id; null for a real Player. */
export function scriptedInfo(playerId: string): ScriptedInfo | null {
  const character = scriptedCharacterOf(playerId);
  return character ? infoOf(character) : null;
}

function infoOf(c: PlacedCharacter): ScriptedInfo {
  const company = companies.find((x) => x.id === c.companyId);
  return {
    companyId: c.companyId,
    companyName: company?.name ?? c.companyId,
    title: company?.levels.find((l) => l.level === c.level)?.title ?? c.level,
    kind: c.kind,
  };
}

export type Suggestion = {
  id: string;
  name: string;
  avatarUrl: null;
  headline: string;
  scripted: ScriptedInfo;
};

/** HR first: the people a new Player most needs to know. */
const KIND_ORDER: Record<CharacterKind, number> = { hr: 0, manager: 1, coworker: 2, founder: 3 };

/** All D1 access for Scripted Characters. */
export function scriptedStore(db: Db) {
  return {
    /**
     * Scripted Characters `me` has no connection or pending request with, who have not been
     * retired: those at `companyId` (the Player's own Company) first, then HR, managers,
     * coworkers and founders. Two small reads: the flag table (about 25 rows) and `me`'s
     * connections among those people.
     */
    async suggest(me: string, companyId: string | null): Promise<Suggestion[]> {
      const active = await db
        .select({ characterId: scriptedCharacters.characterId })
        .from(scriptedCharacters)
        .where(isNull(scriptedCharacters.retiredAt));
      const candidates = active.flatMap((r) => {
        const c = scriptedCharacter(r.characterId);
        return c ? [c] : [];
      });
      if (candidates.length === 0) return [];
      const known = await db
        .select({ requesterId: connections.requesterId, addresseeId: connections.addresseeId })
        .from(connections)
        .where(
          and(
            inArray(
              connections.pairKey,
              candidates.map((c) => pairKey(me, c.playerId)),
            ),
            or(eq(connections.requesterId, me), eq(connections.addresseeId, me)),
          ),
        );
      const taken = new Set(known.flatMap((k) => [k.requesterId, k.addresseeId]));
      return candidates
        .filter((c) => !taken.has(c.playerId))
        .sort(
          (a, b) =>
            Number(b.companyId === companyId) - Number(a.companyId === companyId) ||
            KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
            a.name.localeCompare(b.name),
        )
        .slice(0, SUGGESTIONS_LIMIT)
        .map((c) => ({
          id: c.playerId,
          name: c.name,
          avatarUrl: null,
          headline: renderHeadline(c.headline) ?? "",
          scripted: infoOf(c),
        }));
    },
  };
}
