import { and, eq, gte, sql } from "drizzle-orm";
import { ZWIGGY_PREFIX } from "../../shared/shop";
import type { FoodOrder } from "../../shared/zwiggy";
import type { Db } from "../db";
import { foodOrders, lives, playerItems } from "../db/schema";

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
     * Pays for an order and records it as one atomic D1 batch, or does neither: the charge
     * happens only if the balance covers it and no earlier order is still on its way at
     * `orderedAt`; the order (and the dish in the bag) is written only if the charge changed a row (`changes()`).
     * Returns the new balance, or null if nothing happened (the caller works out why).
     */
    async placePaid(playerId: string, order: FoodOrder, bagId: string): Promise<number | null> {
      const onTheWay = sql`exists (select 1 from ${foodOrders}
        where ${foodOrders.playerId} = ${playerId}
        and ${foodOrders.deliversAt} > ${order.orderedAt})`;
      const charge = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} - ${order.price}`, txnNote: "Zwiggy order" })
        .where(and(eq(lives.playerId, playerId), gte(lives.bankBalance, order.price), sql`not ${onTheWay}`))
        .returning({ bankBalance: lives.bankBalance });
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
      const [paid] = (await db.batch([charge, record, bag])) as [{ bankBalance: number }[], unknown, unknown];
      return paid[0]?.bankBalance ?? null;
    },
  };
}
