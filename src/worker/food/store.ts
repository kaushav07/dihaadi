import { and, eq, gte, sql } from "drizzle-orm";
import { ZWIGGY_PREFIX } from "../../shared/shop";
import type { FoodOrder } from "../../shared/zwiggy";
import type { Db } from "../db";
import { foodOrders, lives, playerItems } from "../db/schema";
import { type Payment, runPaid } from "../economy/payment";

/** All D1 access for Zwiggy orders. */
export function foodStore(db: Db) {
  return {
    /** The Player's latest order, delivered or not, or null if they never ordered. */
    async latest(playerId: string): Promise<FoodOrder | null> {
      const row = await db.select().from(foodOrders).where(eq(foodOrders.playerId, playerId)).get();
      if (!row) return null;
      return {
        itemId: row.itemId,
        price: row.price,
        orderedAt: row.orderedAt.getTime(),
        deliversAt: row.deliversAt.getTime(),
      };
    },

    /**
     * Pays for an order (bank or card) and records it as one atomic D1 batch, or does neither: the
     * payment happens only if the balance or card covers it and no earlier order is still on its way at
     * `orderedAt` and the Jhola has room for the dish under `limit`; the order (and the dish in the bag) is
     * written only if the charge changed a row (`changes()`).
     * Returns the new balance, or null if nothing happened (the caller works out why).
     */
    async placePaid(
      playerId: string,
      order: FoodOrder,
      bagId: string,
      pay: Payment,
      limit: number,
    ): Promise<number | null> {
      const onTheWay = sql`exists (select 1 from ${foodOrders}
        where ${foodOrders.playerId} = ${playerId}
        and ${foodOrders.deliversAt} > ${order.orderedAt})`;
      const record = db
        .insert(foodOrders)
        .select(
          sql`select ${playerId}, ${order.itemId}, ${order.price}, ${order.orderedAt}, ${order.deliversAt}
            where changes() > 0`,
        )
        .onConflictDoUpdate({
          target: foodOrders.playerId,
          set: {
            itemId: sql`excluded.item_id`,
            price: sql`excluded.price`,
            orderedAt: sql`excluded.ordered_at`,
            deliversAt: sql`excluded.delivers_at`,
          },
        });
      // The dish goes in the bag, usable once it is delivered.
      const bag = db.insert(playerItems).select(
        sql`select ${bagId}, ${playerId}, ${ZWIGGY_PREFIX + order.itemId}, ${"zwiggy"}, ${order.deliversAt}
            where changes() > 0`,
      );
      const room = sql`(select count(*) from ${playerItems} where ${playerItems.playerId} = ${playerId}) < ${limit}`;
      return runPaid(db, pay, [record, bag], sql`not ${onTheWay} and ${room}`);
    },

    /** How many things are in the Player's Jhola. */
    async bagCount(playerId: string): Promise<number> {
      const row = await db
        .select({ n: sql<number>`count(*)` })
        .from(playerItems)
        .where(eq(playerItems.playerId, playerId))
        .get();
      return row?.n ?? 0;
    },
  };
}
