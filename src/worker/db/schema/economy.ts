import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { EconomyState } from "../../../shared/economy/state";
import { lives } from "./life";

/**
 * A Life's money-and-life document (home, gadgets, FDs, SIP, card, career, family), one row per
 * Life, made on first use. `rev` changes on every write: a write only applies `where rev = <the
 * rev it read>`, and the balance moves in the same batch only `where changes() > 0`, so two
 * requests can never both spend from the same read.
 */
export const playerEconomy = sqliteTable("player_economy", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => lives.playerId, { onDelete: "cascade" }),
  state: text("state", { mode: "json" }).$type<EconomyState>().notNull(),
  rev: text("rev").notNull(),
});

/**
 * The UPI history: one row per change to a Life's bank balance. Rows are written by the
 * `lives_upi_log` trigger (migration 0020), so every earning and spend is recorded however it
 * happened; the line shown is the `txn_note` the writer set on `lives`, cleared after use.
 * Udhaar card spends are written directly with `card` set: the amount is what the card was
 * charged and the bank balance does not move (`balance_after` is the balance at the time).
 */
export const upiTxns = sqliteTable(
  "upi_txns",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    note: text("note").notNull(),
    at: integer("at", { mode: "timestamp_ms" }).notNull(),
    /** A spend on the Udhaar credit card, not from the bank account. */
    card: integer("card", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [index("upi_txns_player").on(t.playerId, t.id)],
);

export type PlayerEconomyRow = typeof playerEconomy.$inferSelect;
export type UpiTxnRow = typeof upiTxns.$inferSelect;
