import { and, eq, inArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { skills } from "../../shared/skills";
import type { Db } from "../db";
import { lives, playerAchievements, type WorkCompletionRow, workCompletions } from "../db/schema";

const maxLevelOf = (skillId: string) => skills.find((s) => s.id === skillId)?.maxLevel ?? 10;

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
     * Records a completion, raises the Skills and awards Achievements, as one atomic batch.
     * Skills grow by `gains` on top of whatever they are when the batch runs (capped at each
     * Skill's max), never set from a copy read earlier, so a simultaneous completion or a
     * finished course is not overwritten. Returns null if this item was already completed
     * (nothing else is written), otherwise the Achievement ids that were new to the Player.
     */
    async complete(input: {
      row: WorkCompletionRow;
      gains: { skillId: string; gain: number }[];
      achievementIds: string[];
    }): Promise<{ newAchievements: string[] } | null> {
      const { row, gains, achievementIds } = input;
      const record = db
        .insert(workCompletions)
        .values(row)
        .onConflictDoNothing()
        .returning({ id: workCompletions.itemId });
      const writes: BatchItem<"sqlite">[] = [];
      const grown = gains.filter((g) => g.gain > 0);
      if (grown.length > 0) {
        const paths = grown.map((g) => {
          const path = `$."${g.skillId}"`;
          const before = sql`coalesce(json_extract(${lives.skills}, ${path}), 0)`;
          return sql`${path}, max(${before}, min(${maxLevelOf(g.skillId)}, round(${before} + ${g.gain}, 2)))`;
        });
        writes.push(
          db
            .update(lives)
            .set({ skills: sql`json_set(${lives.skills}, ${sql.join(paths, sql`, `)})` })
            .where(and(eq(lives.playerId, row.playerId), sql`changes() > 0`)),
        );
      }
      const at = row.completedAt.getTime();
      const earn =
        achievementIds.length > 0
          ? db
              .insert(playerAchievements)
              .select(
                sql.join(
                  achievementIds.map((a) => sql`select ${row.playerId}, ${a}, ${at} where changes() > 0`),
                  sql` union all `,
                ),
              )
              .onConflictDoNothing()
              .returning({ id: playerAchievements.achievementId })
          : null;
      const results = (await db.batch([record, ...writes, ...(earn ? [earn] : [])])) as unknown[];
      if ((results[0] as unknown[]).length === 0) return null;
      const earned = earn ? (results.at(-1) as { id: string }[]) : [];
      return { newAchievements: earned.map((e) => e.id) };
    },
  };
}
