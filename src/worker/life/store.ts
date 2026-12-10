import { eq } from "drizzle-orm";
import type { NewLife } from "../../shared/life";
import type { Db } from "../db";
import { type LifeRow, lives } from "../db/schema";

/** A Life as the API returns it. */
export type LifeView = Omit<LifeRow, "playerId">;

/** All D1 access for Lives. */
export function lifeStore(db: Db) {
  return {
    async get(playerId: string): Promise<LifeView | null> {
      const row = await db.select().from(lives).where(eq(lives.playerId, playerId)).get();
      if (!row) return null;
      const { playerId: _, ...life } = row;
      return life;
    },

    /** Returns false if the Player already has a Life. */
    async create(playerId: string, life: NewLife): Promise<boolean> {
      const rows = await db
        .insert(lives)
        .values({ playerId, ...life })
        .onConflictDoNothing()
        .returning({ id: lives.playerId });
      return rows.length > 0;
    },

    /** Erases the Player's Life completely. */
    async delete(playerId: string): Promise<void> {
      await db.delete(lives).where(eq(lives.playerId, playerId));
    },
  };
}
