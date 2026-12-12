import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { ActiveGig, GigOffer } from "../../../shared/gigs";
import { lives } from "./life";

/**
 * A Player's life as a gig partner: whether they are online and on which app, the order on
 * offer, the gig in progress, and their record (one row per Life, made on first going online).
 */
export const gigPartners = sqliteTable("gig_partners", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => lives.playerId, { onDelete: "cascade" }),
  /** The app the Player is online on, or null when offline. */
  onlineApp: text("online_app"),
  offer: text("offer", { mode: "json" }).$type<GigOffer>(),
  gig: text("gig", { mode: "json" }).$type<ActiveGig>(),
  /** Offers made so far; seeds the next one. */
  offers: integer("offers").notNull().default(0),
  completed: integer("completed").notNull().default(0),
  /** Whole rupees earned from gigs, all time. */
  earned: integer("earned").notNull().default(0),
  ratingSum: integer("rating_sum").notNull().default(0),
  ratingCount: integer("rating_count").notNull().default(0),
  /** The partner rating in hundredths: a moving average, new partners at 4.80 (shared/gig-rating). */
  stars: integer("stars").notNull().default(480),
  /** Game day ("YYYY-MM-DD") and gigs finished on it, for the daily incentive. */
  dayKey: text("day_key"),
  dayOrders: integer("day_orders").notNull().default(0),
  /** Game day ("YYYY-MM-DD") the Player last paid the daily rent on a ride-gig vehicle, or null. */
  rentalDay: text("rental_day"),
  /** Which kind of vehicle that day's rent was for ("two-wheeler" or "car"): each is rented on its own. */
  rentalVehicle: text("rental_vehicle"),
});

export type GigPartnerRow = typeof gigPartners.$inferSelect;
