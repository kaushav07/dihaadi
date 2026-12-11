import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { lives } from "./life";

/**
 * Cinema tickets bought at a mall's multiplex: one seat at one show. A seat is sold once per
 * show (the unique index), so two Players racing for it cannot both get it; the charge and the
 * ticket are one batch, so a seat already gone costs nothing.
 */
export const cinemaTickets = sqliteTable(
  "cinema_tickets",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    mallId: text("mall_id").notNull(),
    /** The show's id, "<year>-<month>-<day>-<slot>" on the World Clock (shared/cinema.ts). */
    showId: text("show_id").notNull(),
    seat: text("seat").notNull(),
    price: integer("price").notNull(),
    boughtAt: integer("bought_at", { mode: "timestamp_ms" }).notNull(),
    /** Set once the Player sat through to the end and got the film's lift. */
    watchedAt: integer("watched_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    uniqueIndex("cinema_tickets_seat").on(t.mallId, t.showId, t.seat),
    index("cinema_tickets_player").on(t.playerId),
  ],
);

export type CinemaTicketRow = typeof cinemaTickets.$inferSelect;
