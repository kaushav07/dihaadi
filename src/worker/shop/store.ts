import { and, asc, eq, gte, lte, type SQL, sql } from "drizzle-orm";
import { NEEDS_START, type Needs, type NeedsRecord } from "../../shared/needs";
import type { Db } from "../db";
import { lives, type PlayerItemRow, playerItems, playerNeeds } from "../db/schema";

/** One thing going into the bag. */
export type NewBagItem = { id: string; itemId: string; source: string; availableAt: number };

/**
 * All D1 access for needs and the bag. Every purchase is one atomic batch: the charge first,
 * guarded on the balance (and the bag's room), then the rest only `where changes() > 0`, so a
 * refused charge writes nothing.
 */
/**
 * Sets the Player's needs as of `at`, only where `guard` holds (e.g. `changes() > 0` in a batch).
 * Eating counts as being seen playing.
 */
export function needsWrite(db: Db, playerId: string, needs: Needs, at: number, guard: SQL) {
  return db
    .insert(playerNeeds)
    .select(sql`select ${playerId}, ${needs.bhookh}, ${needs.energy}, ${at}, ${at} where ${guard}`)
    .onConflictDoUpdate({
      target: playerNeeds.playerId,
      set: {
        bhookh: sql`excluded.bhookh`,
        energy: sql`excluded.energy`,
        updatedAt: sql`excluded.updated_at`,
        seenAt: sql`excluded.seen_at`,
      },
    });
}

export function shopStore(db: Db) {
  const charge = (playerId: string, price: number, extra?: SQL) =>
    db
      .update(lives)
      .set({ bankBalance: sql`${lives.bankBalance} - ${price}`, txnNote: "Shop purchase" })
      .where(and(eq(lives.playerId, playerId), gte(lives.bankBalance, price), extra))
      .returning({ bankBalance: lives.bankBalance });

  const bagInsert = (playerId: string, items: NewBagItem[]) => {
    const rows = items.map(
      (i) => sql`select ${i.id}, ${playerId}, ${i.itemId}, ${i.source}, ${i.availableAt} where changes() > 0`,
    );
    return db.insert(playerItems).select(sql.join(rows, sql` union all `));
  };

  return {
    /**
     * The needs as last set; a Life that never ate starts at {@link NEEDS_START} when it began,
     * so it still gets hungry. Null without a Life.
     */
    async needs(playerId: string): Promise<NeedsRecord | null> {
      return (await this.needsSeen(playerId))?.record ?? null;
    },

    /** The needs as last set, and when the Player was last seen playing (null: not since). */
    async needsSeen(playerId: string): Promise<{ record: NeedsRecord; seenAt: number | null } | null> {
      const row = await db
        .select({
          bhookh: playerNeeds.bhookh,
          energy: playerNeeds.energy,
          updatedAt: playerNeeds.updatedAt,
          seenAt: playerNeeds.seenAt,
          createdAt: lives.createdAt,
        })
        .from(lives)
        .leftJoin(playerNeeds, eq(playerNeeds.playerId, lives.playerId))
        .where(eq(lives.playerId, playerId))
        .get();
      if (!row) return null;
      if (row.bhookh === null || row.energy === null || row.updatedAt === null) {
        return { record: { ...NEEDS_START, at: row.createdAt.getTime() }, seenAt: null };
      }
      return {
        record: { bhookh: row.bhookh, energy: row.energy, at: row.updatedAt.getTime() },
        seenAt: row.seenAt?.getTime() ?? null,
      };
    },

    /**
     * Notes the Player was seen at `now`. With `record` (needs restamped after time away), also
     * writes it, unless the stored needs changed since `wasAt` (someone ate meanwhile).
     */
    async seen(playerId: string, now: number, record: NeedsRecord, wasAt: number): Promise<void> {
      await db
        .insert(playerNeeds)
        .values({
          playerId,
          bhookh: record.bhookh,
          energy: record.energy,
          updatedAt: new Date(record.at),
          seenAt: new Date(now),
        })
        .onConflictDoUpdate({
          target: playerNeeds.playerId,
          set: {
            bhookh: sql`case when ${playerNeeds.updatedAt} = ${wasAt} then excluded.bhookh else ${playerNeeds.bhookh} end`,
            energy: sql`case when ${playerNeeds.updatedAt} = ${wasAt} then excluded.energy else ${playerNeeds.energy} end`,
            updatedAt: sql`case when ${playerNeeds.updatedAt} = ${wasAt} then excluded.updated_at else ${playerNeeds.updatedAt} end`,
            seenAt: sql`excluded.seen_at`,
          },
        });
    },

    async bag(playerId: string): Promise<PlayerItemRow[]> {
      return db
        .select()
        .from(playerItems)
        .where(eq(playerItems.playerId, playerId))
        .orderBy(asc(playerItems.availableAt), asc(playerItems.id))
        .all();
    },

    /** Pays and eats on the spot. Returns the new balance, or null if the balance was short. */
    async buyAndEat(playerId: string, price: number, needs: Needs, now: number): Promise<number | null> {
      const [paid] = (await db.batch([
        charge(playerId, price),
        needsWrite(db, playerId, needs, now, sql`changes() > 0`),
      ])) as [{ bankBalance: number }[], unknown];
      return paid[0]?.bankBalance ?? null;
    },

    /**
     * Pays and puts things in the bag, if they fit under `limit`. Returns the new balance, or
     * null if the balance was short or the bag full (the caller works out which).
     */
    async buyToBag(
      playerId: string,
      price: number,
      items: NewBagItem[],
      limit: number,
      /** The needs after the lift of something new (clothes, shoes), written only if the rest was. */
      lift?: { needs: Needs; now: number },
    ): Promise<number | null> {
      const room = sql`(select count(*) from ${playerItems} where ${playerItems.playerId} = ${playerId}) + ${items.length} <= ${limit}`;
      const [paid] = (await (lift
        ? db.batch([
            charge(playerId, price, room),
            bagInsert(playerId, items),
            needsWrite(db, playerId, lift.needs, lift.now, sql`changes() > 0`),
          ])
        : db.batch([charge(playerId, price, room), bagInsert(playerId, items)]))) as [
        { bankBalance: number }[],
        ...unknown[],
      ];
      return paid[0]?.bankBalance ?? null;
    },

    /** The oldest usable one of an item in the bag, if any. */
    async usable(playerId: string, itemId: string, now: number): Promise<PlayerItemRow | null> {
      const row = await db
        .select()
        .from(playerItems)
        .where(
          and(
            eq(playerItems.playerId, playerId),
            eq(playerItems.itemId, itemId),
            lte(playerItems.availableAt, new Date(now)),
          ),
        )
        .orderBy(asc(playerItems.availableAt))
        .limit(1)
        .get();
      return row ?? null;
    },

    /** Takes one thing out of the bag and sets the needs; false if someone else took it first. */
    async eatFromBag(playerId: string, rowId: string, needs: Needs, now: number): Promise<boolean> {
      const [gone] = (await db.batch([
        db
          .delete(playerItems)
          .where(and(eq(playerItems.id, rowId), eq(playerItems.playerId, playerId)))
          .returning({ id: playerItems.id }),
        needsWrite(db, playerId, needs, now, sql`changes() > 0`),
      ])) as [{ id: string }[], unknown];
      return gone.length > 0;
    },
  };
}
