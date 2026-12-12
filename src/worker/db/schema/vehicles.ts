import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { lives } from "./life";

/**
 * The Player's own vehicles, bought second-hand: a Life may keep several (a scooter and a car)
 * and picks which to ride. Fuel is in thousandths of a litre (petrol) or kilo (CNG); papers run
 * until the given real UTC ms.
 */
export const vehicles = sqliteTable(
  "vehicles",
  {
    /** Rows from before several vehicles were allowed use the player id. */
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    /** A `VehicleModel`: activa, splendor, alto or wagonr. */
    model: text("model").notNull(),
    year: integer("year").notNull(),
    fuel: integer("fuel").notNull(),
    pucUntil: integer("puc_until", { mode: "timestamp_ms" }).notNull(),
    insuredUntil: integer("insured_until", { mode: "timestamp_ms" }).notNull(),
    helmet: integer("helmet", { mode: "boolean" }).notNull().default(false),
    boughtAt: integer("bought_at", { mode: "timestamp_ms" }).notNull(),
    /** Whole rupees paid for it, the base of its resale price; 0 for rows bought before this was kept. */
    price: integer("price").notNull().default(0),
    /** Whether the RC is in the Player's name; an owner sale leaves the transfer to the buyer. */
    rcTransferred: integer("rc_transferred", { mode: "boolean" }).notNull().default(true),
    /** When the towing crane took it from a no-parking spot; null while the Player has it. */
    impoundedAt: integer("impounded_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("vehicles_player_idx").on(t.playerId)],
);

/** Driving licences a Player has passed the test for, one row per class. */
export const licences = sqliteTable(
  "licences",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    /** "two-wheeler" (MCWG) or "car" (LMV). */
    kind: text("kind").notNull(),
    passedAt: integer("passed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.kind] })],
);

/** Traffic challans issued on drives; paid on the phone. */
export const challans = sqliteTable(
  "challans",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    /** An `Offence`: no-helmet, red-light, puc-expired, no-insurance or no-parking. */
    offence: text("offence").notNull(),
    /** Whole rupees. */
    amount: integer("amount").notNull(),
    issuedAt: integer("issued_at", { mode: "timestamp_ms" }).notNull(),
    paidAt: integer("paid_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("challans_player_idx").on(t.playerId)],
);

export type VehicleRow = typeof vehicles.$inferSelect;
export type ChallanRow = typeof challans.$inferSelect;
export type LicenceRow = typeof licences.$inferSelect;
