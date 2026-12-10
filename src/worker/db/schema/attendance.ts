import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { lives } from "./life";

/**
 * Check-ins and attendance (ADR 0003). Every table references `lives.player_id` with
 * `on delete cascade`, so starting over erases them.
 *
 * Nothing is written while a Player is away: when they next Check in, the workdays since
 * `processed_until` are resolved in one pass (`src/shared/attendance.ts`) and only the totals
 * per game month and the new cursor are written, in one batch.
 */

/** One row per Player per real day (IST date, "YYYY-MM-DD") on which they opened the game. */
export const checkIns = sqliteTable(
  "check_ins",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    day: text("day").notNull(),
    checkedInAt: integer("checked_in_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.day] })],
);

/** Where attendance catch-up got to for the current Job, and the Leave Balance left. */
export const attendance = sqliteTable("attendance", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => lives.playerId, { onDelete: "cascade" }),
  /** The Job this cursor belongs to; a different Job starts a fresh cursor and balance. */
  jobStartedAt: integer("job_started_at", { mode: "timestamp_ms" }).notNull(),
  /** Every workday whose shift started before this instant has been resolved. */
  processedUntil: integer("processed_until", { mode: "timestamp_ms" }).notNull(),
  casualLeft: integer("casual_left").notNull(),
  sickLeft: integer("sick_left").notNull(),
  earnedLeft: integer("earned_left").notNull(),
  /** The game year the Leave Balance belongs to; the next year's allowance accrues on its first workday. */
  leaveYear: integer("leave_year").notNull().default(0),
});

/** Totals of resolved workdays per Player per game month ("YYYY-MM"). */
export const attendanceMonths = sqliteTable(
  "attendance_months",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    month: text("month").notNull(),
    present: integer("present").notNull().default(0),
    casual: integer("casual").notNull().default(0),
    sick: integer("sick").notNull().default(0),
    earned: integer("earned").notNull().default(0),
    unpaid: integer("unpaid").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.month] })],
);

export type AttendanceRow = typeof attendance.$inferSelect;
export type AttendanceMonthRow = typeof attendanceMonths.$inferSelect;
