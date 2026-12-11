import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { lives } from "./life";

/**
 * The Player's own vehicle, bought second-hand. One per Life; no row means none. Fuel is in
 * thousandths of a litre (petrol) or kilo (CNG); papers run until the given real UTC ms.
 */
export const vehicles = sqliteTable("vehicles", {
  playerId: text("player_id")
    .primaryKey()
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
});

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
