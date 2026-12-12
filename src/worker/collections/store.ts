import { and, eq, sql } from "drizzle-orm";
import type { Stamps } from "../../shared/social/collections";
import type { Db } from "../db";
import { collectionStamps, headlineTitles, lives, socialClaims } from "../db/schema";

export type Stamp = { kind: "place" | "zone" | "dish"; id: string };

/** All D1 access for collection stamps and the rewards (story chapters, badges) taken once each. */
export function collectionStore(db: Db) {
  return {
    async stamps(playerId: string): Promise<Stamps> {
      const rows = await db
        .select({ kind: collectionStamps.kind, id: collectionStamps.itemId })
        .from(collectionStamps)
        .where(eq(collectionStamps.playerId, playerId))
        .all();
      const of = (kind: Stamp["kind"]) => new Set(rows.filter((r) => r.kind === kind).map((r) => r.id));
      return { places: of("place"), zones: of("zone"), dishes: of("dish") };
    },

    /** Records stamps not yet held, in one statement. Returns the ones that were new. */
    async stamp(playerId: string, stamps: Stamp[], now: number): Promise<Stamp[]> {
      if (stamps.length === 0) return [];
      const rows = await db
        .insert(collectionStamps)
        .values(stamps.map((s) => ({ playerId, kind: s.kind, itemId: s.id, at: new Date(now) })))
        .onConflictDoNothing()
        .returning({ kind: collectionStamps.kind, id: collectionStamps.itemId });
      return rows;
    },

    /** The badge whose title the Player shows on LinkedOut, or null. */
    async headlineTitle(playerId: string): Promise<string | null> {
      const row = await db
        .select({ badgeId: headlineTitles.badgeId })
        .from(headlineTitles)
        .where(eq(headlineTitles.playerId, playerId))
        .get();
      return row?.badgeId ?? null;
    },

    /** Shows a badge's title on LinkedOut, or none with null. */
    async setHeadlineTitle(playerId: string, badgeId: string | null, now: number): Promise<void> {
      if (badgeId === null) {
        await db.delete(headlineTitles).where(eq(headlineTitles.playerId, playerId));
        return;
      }
      const set = { badgeId, setAt: new Date(now) };
      await db
        .insert(headlineTitles)
        .values({ playerId, ...set })
        .onConflictDoUpdate({ target: headlineTitles.playerId, set });
    },

    async claims(playerId: string): Promise<Set<string>> {
      const rows = await db
        .select({ id: socialClaims.claimId })
        .from(socialClaims)
        .where(eq(socialClaims.playerId, playerId))
        .all();
      return new Set(rows.map((r) => r.id));
    },

    /**
     * Takes a reward once: records the claim and credits the bank as one atomic batch, or neither.
     * Returns the new balance, or null if it was already claimed.
     */
    async claimPaid(playerId: string, claimId: string, reward: number, now: number): Promise<number | null> {
      const claim = db
        .insert(socialClaims)
        .values({ playerId, claimId, reward, claimedAt: new Date(now) })
        .onConflictDoNothing()
        .returning({ claimId: socialClaims.claimId });
      const pay = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} + ${reward}` })
        .where(and(eq(lives.playerId, playerId), sql`changes() > 0`))
        .returning({ bankBalance: lives.bankBalance });
      const [, paid] = (await db.batch([claim, pay])) as [unknown, { bankBalance: number }[]];
      return paid[0]?.bankBalance ?? null;
    },
  };
}
