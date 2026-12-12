import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { lives } from "./life";

/**
 * A Player's Bhookh and Energy as last set (eating, or the first read). They run down with the
 * World Clock and are worked out on read from `updated_at` (ADR 0005: no server ticks).
 */
export const playerNeeds = sqliteTable("player_needs", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => lives.playerId, { onDelete: "cascade" }),
  bhookh: integer("bhookh").notNull(),
  energy: integer("energy").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  /**
   * The last time the Player was seen playing (any needs read, e.g. the HUD's refresh), so needs
   * pause while they are away (`resumeAfterOffline`). Null: never seen since `updated_at`.
   */
  seenAt: integer("seen_at", { mode: "timestamp_ms" }),
});

/**
 * The Player's bag: one row per thing bought and not yet eaten or used. Deliveries (Zwiggy,
 * Zeptoh) are in the bag from the start, but only usable once `available_at` has passed.
 */
export const playerItems = sqliteTable(
  "player_items",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    /** A catalog item id, or `zwiggy:<dish id>`. */
    itemId: text("item_id").notNull(),
    /** Where it came from: a shop id, "zwiggy" or "zeptoh". */
    source: text("source").notNull(),
    availableAt: integer("available_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("player_items_player").on(t.playerId)],
);

export type PlayerItemRow = typeof playerItems.$inferSelect;
