import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { lives } from "./life";

/**
 * A Player's latest Zwiggy order: one row per Life, replaced by the next order. Delivery is
 * worked out from `delivers_at` on read (ADR 0005: no server ticks).
 */
export const foodOrders = sqliteTable("food_orders", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => lives.playerId, { onDelete: "cascade" }),
  itemId: text("item_id").notNull(),
  /** Whole rupees paid. */
  price: integer("price").notNull(),
  orderedAt: integer("ordered_at", { mode: "timestamp_ms" }).notNull(),
  deliversAt: integer("delivers_at", { mode: "timestamp_ms" }).notNull(),
});

export type FoodOrderRow = typeof foodOrders.$inferSelect;
