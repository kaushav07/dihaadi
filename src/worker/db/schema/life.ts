import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { players } from "./auth";

/**
 * A Player's Life. The primary key is the Player id, so each Player has at most one.
 * Deleting a Life (starting over) removes the row; later per-Life tables should
 * reference `player_id` with `on delete cascade` so they go with it.
 *
 * Money is whole rupees in an integer. Skills are one JSON object ({ skillId: level }):
 * a Life always reads and writes its Skills as a whole, and a child table would add
 * joins for no query we need yet.
 */
export const lives = sqliteTable("lives", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => players.id, { onDelete: "cascade" }),
  degreeId: text("degree_id").notNull(),
  collegeTierId: text("college_tier_id").notNull(),
  cityId: text("city_id").notNull(),
  areaId: text("area_id").notNull(),
  homeKind: text("home_kind", { enum: ["single-room"] }).notNull(),
  bankBalance: integer("bank_balance").notNull(),
  skills: text("skills", { mode: "json" }).$type<Record<string, number>>().notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  /**
   * The line for the next UPI history row: whoever changes `bank_balance` sets it in the same
   * update, and the `lives_upi_log` trigger records it and clears it (migration 0020).
   */
  txnNote: text("txn_note"),
});

export type LifeRow = typeof lives.$inferSelect;
