import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { lives } from "./life";

/**
 * Where a Player's Life is on the NCR Map. No row means at Home, so a new Life
 * needs no insert, and starting over (deleting the Life) sends the Player home.
 *
 * `place` is a place key (`home`, `station:<id>`, `hub:<id>`). While travelling
 * it is the destination and the trip columns are set; arrival is worked out from
 * `arrives_at` on read (ADR 0005: no server ticks), so they are never cleared on a timer.
 */
export const playerLocations = sqliteTable("player_locations", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => lives.playerId, { onDelete: "cascade" }),
  place: text("place").notNull(),
  tripFrom: text("trip_from"),
  departsAt: integer("departs_at", { mode: "timestamp_ms" }),
  arrivesAt: integer("arrives_at", { mode: "timestamp_ms" }),
  /** Whole rupees paid for the trip. */
  fare: integer("fare"),
});

export type PlayerLocationRow = typeof playerLocations.$inferSelect;
