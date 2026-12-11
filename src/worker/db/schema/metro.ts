import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { lives } from "./life";

/**
 * A Player's Delhi Metro Smart Card: its travel value and the refundable deposit paid for it.
 * One card per Life; no row means no card.
 */
export const metroCards = sqliteTable("metro_cards", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => lives.playerId, { onDelete: "cascade" }),
  /** Whole rupees of travel value on the card. */
  balance: integer("balance").notNull(),
  /** Whole rupees, refunded when the card is handed back. */
  deposit: integer("deposit").notNull(),
  boughtAt: integer("bought_at", { mode: "timestamp_ms" }).notNull(),
});

/**
 * Where a Player stands with the metro's fare gates: a token bought for one journey (not yet
 * used), and the station they tapped in at while they are inside the paid area. Fares are
 * worked out when they tap out.
 */
export const metroPasses = sqliteTable("metro_passes", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => lives.playerId, { onDelete: "cascade" }),
  /** Station the unused token was bought at (it only opens that station's gates). */
  tokenStationId: text("token_station_id"),
  /** Whole rupees the token was bought for. */
  tokenFare: integer("token_fare"),
  tokenBoughtAt: integer("token_bought_at", { mode: "timestamp_ms" }),
  /** Inside the paid area: the station tapped in at, when, and with what. */
  entryStationId: text("entry_station_id"),
  enteredAt: integer("entered_at", { mode: "timestamp_ms" }),
  /** "card" or "token". */
  entryMedia: text("entry_media"),
  /** The fare a token used to enter was bought for. */
  entryTokenFare: integer("entry_token_fare"),
});

export type MetroCardRow = typeof metroCards.$inferSelect;
export type MetroPassRow = typeof metroPasses.$inferSelect;
