import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { MonthAttendance } from "../../shared/attendance";
import type { Db } from "../db";
import { type AttendanceRow, attendance, attendanceMonths, checkIns, jobs, lives } from "../db/schema";

/** All D1 access for Check-ins and attendance. Writes are returned as queries for one batch. */
export function checkInStore(db: Db) {
  return {
    async hasLife(playerId: string): Promise<boolean> {
      const row = await db.select({ id: lives.playerId }).from(lives).where(eq(lives.playerId, playerId)).get();
      return row !== undefined;
    },

    async job(playerId: string) {
      return (await db.select().from(jobs).where(eq(jobs.playerId, playerId)).get()) ?? null;
    },

    async state(playerId: string): Promise<AttendanceRow | null> {
      return (await db.select().from(attendance).where(eq(attendance.playerId, playerId)).get()) ?? null;
    },

    /** Real days with a Check-in on or after `fromDay`. */
    async checkInDays(playerId: string, fromDay: string): Promise<Set<string>> {
      const rows = await db
        .select({ day: checkIns.day })
        .from(checkIns)
        .where(and(eq(checkIns.playerId, playerId), gte(checkIns.day, fromDay)));
      return new Set(rows.map((r) => r.day));
    },

    /** The latest real day with a Check-in before `day`, if any. */
    async lastCheckInBefore(playerId: string, day: string): Promise<string | null> {
      const row = await db
        .select({ day: checkIns.day })
        .from(checkIns)
        .where(and(eq(checkIns.playerId, playerId), lt(checkIns.day, day)))
        .orderBy(desc(checkIns.day))
        .limit(1)
        .get();
      return row?.day ?? null;
    },

    insertCheckIn(playerId: string, day: string, at: Date): BatchItem<"sqlite"> {
      return db.insert(checkIns).values({ playerId, day, checkedInAt: at }).onConflictDoNothing();
    },

    saveState(row: AttendanceRow): BatchItem<"sqlite"> {
      const { playerId: _, ...rest } = row;
      return db.insert(attendance).values(row).onConflictDoUpdate({ target: attendance.playerId, set: rest });
    },

    /** Adds a month's newly resolved workdays to its totals. */
    addMonth(playerId: string, m: MonthAttendance): BatchItem<"sqlite"> {
      return db
        .insert(attendanceMonths)
        .values({ playerId, ...m })
        .onConflictDoUpdate({
          target: [attendanceMonths.playerId, attendanceMonths.month],
          set: {
            present: sql`${attendanceMonths.present} + excluded.present`,
            casual: sql`${attendanceMonths.casual} + excluded.casual`,
            sick: sql`${attendanceMonths.sick} + excluded.sick`,
            earned: sql`${attendanceMonths.earned} + excluded.earned`,
            unpaid: sql`${attendanceMonths.unpaid} + excluded.unpaid`,
          },
        });
    },
  };
}
