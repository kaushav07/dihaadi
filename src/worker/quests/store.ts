import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../db";
import { lives, sideQuests } from "../db/schema";

export type SideQuestState = {
  questId: string;
  status: "accepted" | "done";
  acceptedAt: number;
  doneAt: number | null;
  reward: number;
  /** Act objectives: how many times the Player has done the act today. */
  progress: number;
};

/** All D1 access for side quests. */
export function questStore(db: Db) {
  return {
    /** Every quest the Player accepted or did on this game day. */
    async today(playerId: string, gameDay: string): Promise<SideQuestState[]> {
      const rows = await db
        .select()
        .from(sideQuests)
        .where(and(eq(sideQuests.playerId, playerId), eq(sideQuests.gameDay, gameDay)));
      return rows.map((r) => ({
        questId: r.questId,
        status: r.status,
        acceptedAt: r.acceptedAt.getTime(),
        doneAt: r.doneAt?.getTime() ?? null,
        reward: r.reward,
        progress: r.progress,
      }));
    },

    async get(playerId: string, questId: string, gameDay: string): Promise<SideQuestState | null> {
      const r = await db
        .select()
        .from(sideQuests)
        .where(and(eq(sideQuests.playerId, playerId), eq(sideQuests.questId, questId), eq(sideQuests.gameDay, gameDay)))
        .get();
      if (!r) return null;
      return {
        questId: r.questId,
        status: r.status,
        acceptedAt: r.acceptedAt.getTime(),
        doneAt: r.doneAt?.getTime() ?? null,
        reward: r.reward,
        progress: r.progress,
      };
    },

    /**
     * Counts one act towards an accepted quest, up to `max`, in one statement (two taps at once
     * both count, neither is lost). Returns the new count, or null if the quest is not on.
     */
    async addProgress(playerId: string, questId: string, gameDay: string, max: number): Promise<number | null> {
      const rows = await db
        .update(sideQuests)
        .set({ progress: sql`min(${sideQuests.progress} + 1, ${max})` })
        .where(
          and(
            eq(sideQuests.playerId, playerId),
            eq(sideQuests.questId, questId),
            eq(sideQuests.gameDay, gameDay),
            eq(sideQuests.status, "accepted"),
          ),
        )
        .returning({ progress: sideQuests.progress });
      return rows[0]?.progress ?? null;
    },

    /** Takes the quest on for the day. False if it was already accepted or done today (the primary key refuses). */
    async accept(playerId: string, questId: string, gameDay: string, now: number): Promise<boolean> {
      const rows = await db
        .insert(sideQuests)
        .values({ playerId, questId, gameDay, status: "accepted", acceptedAt: new Date(now) })
        .onConflictDoNothing()
        .returning({ questId: sideQuests.questId });
      return rows.length > 0;
    },

    /**
     * Marks the quest done and pays the reward as one atomic D1 batch, or does neither. The first
     * statement flips `accepted` to `done` only while it is still `accepted`; the second credits the
     * bank only if the first changed a row (`changes()`). Two simultaneous requests cannot both pay:
     * the loser changes nothing. Returns the new balance, or null if nothing happened.
     */
    async completePaid(
      playerId: string,
      questId: string,
      gameDay: string,
      now: number,
      reward: number,
    ): Promise<number | null> {
      const finish = db
        .update(sideQuests)
        .set({ status: "done", doneAt: new Date(now), reward })
        .where(
          and(
            eq(sideQuests.playerId, playerId),
            eq(sideQuests.questId, questId),
            eq(sideQuests.gameDay, gameDay),
            eq(sideQuests.status, "accepted"),
          ),
        )
        .returning({ questId: sideQuests.questId });
      const pay = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} + ${reward}`, txnNote: "Side quest reward" })
        .where(and(eq(lives.playerId, playerId), sql`changes() > 0`))
        .returning({ bankBalance: lives.bankBalance });
      const [, paid] = (await db.batch([finish, pay])) as [unknown, { bankBalance: number }[]];
      return paid[0]?.bankBalance ?? null;
    },
  };
}
