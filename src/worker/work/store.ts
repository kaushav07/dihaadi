import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "../db";
import { lives, playerAchievements, type WorkCompletionRow, workCompletions } from "../db/schema";

/** All D1 access for Work Items. Only completions are stored; items themselves are generated. */
export function workStore(db: Db) {
  return {
    /** Completion rows among these item ids (a handful: the inbox window). */
    async completions(playerId: string, itemIds: string[]): Promise<Map<string, WorkCompletionRow>> {
      if (itemIds.length === 0) return new Map();
      const rows = await db
        .select()
        .from(workCompletions)
        .where(and(eq(workCompletions.playerId, playerId), inArray(workCompletions.itemId, itemIds)));
      return new Map(rows.map((r) => [r.itemId, r]));
    },

    /** Ids of the items completed from a game month, "YYYY-MM": at most a few dozen rows. */
    async doneInMonth(playerId: string, gameMonth: string): Promise<Set<string>> {
      const rows = await db
        .select({ itemId: workCompletions.itemId })
        .from(workCompletions)
        .where(and(eq(workCompletions.playerId, playerId), eq(workCompletions.gameMonth, gameMonth)));
      return new Set(rows.map((r) => r.itemId));
    },

    /**
     * Records a completion, raises the Skills and awards Achievements: one to three writes in all.
     * Returns null if this item was already completed (nothing else is written), otherwise the
     * Achievement ids that were new to the Player.
     */
    async complete(input: {
      row: WorkCompletionRow;
      skills: Record<string, number>;
      achievementIds: string[];
    }): Promise<{ newAchievements: string[] } | null> {
      const { row, skills, achievementIds } = input;
      const inserted = await db
        .insert(workCompletions)
        .values(row)
        .onConflictDoNothing()
        .returning({ id: workCompletions.itemId });
      if (inserted.length === 0) return null;
      await db.update(lives).set({ skills }).where(eq(lives.playerId, row.playerId));
      if (achievementIds.length === 0) return { newAchievements: [] };
      const earned = await db
        .insert(playerAchievements)
        .values(
          achievementIds.map((achievementId) => ({ playerId: row.playerId, achievementId, earnedAt: row.completedAt })),
        )
        .onConflictDoNothing()
        .returning({ id: playerAchievements.achievementId });
      return { newAchievements: earned.map((e) => e.id) };
    },
  };
}
