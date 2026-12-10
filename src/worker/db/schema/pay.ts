import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Payslip } from "../../../shared/payroll";
import { lives } from "./life";

/**
 * One row per Player per settled game month ("YYYY-MM"): pay day and rent, worked out lazily on
 * the first Check-in after the month ends (no cron, ADR 0005). The primary key makes settling a
 * month idempotent, and the latest row is the cursor for the next pay day.
 */
export const payslips = sqliteTable(
  "payslips",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    month: text("month").notNull(),
    /** Null in a month without a Job: only rent was due. */
    companyId: text("company_id"),
    title: text("title"),
    payslip: text("payslip", { mode: "json" }).$type<Payslip>(),
    inHand: integer("in_hand").notNull(),
    rent: integer("rent").notNull(),
    /** Bank balance right after this month's In-hand and rent. */
    balanceAfter: integer("balance_after").notNull(),
    settledAt: integer("settled_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.month] })],
);

export type PayslipRow = typeof payslips.$inferSelect;
