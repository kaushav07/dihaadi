import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { MonthAttendance } from "../../shared/attendance";
import type { Db } from "../db";
import {
  type AttendanceRow,
  attendance,
  attendanceMonths,
  checkIns,
  jobs,
  lives,
  type PayslipRow,
  payslips,
} from "../db/schema";

/** All D1 access for Check-ins and attendance. Writes are returned as queries for one batch. */
export function checkInStore(db: Db) {
  return {
    async life(playerId: string) {
      return (
        (await db
          .select({ bankBalance: lives.bankBalance, cityId: lives.cityId, createdAt: lives.createdAt })
          .from(lives)
          .where(eq(lives.playerId, playerId))
          .get()) ?? null
      );
    },

    /** The latest settled game month, if any. */
    async lastSettledMonth(playerId: string): Promise<string | null> {
      const row = await db
        .select({ month: payslips.month })
        .from(payslips)
        .where(eq(payslips.playerId, playerId))
        .orderBy(desc(payslips.month))
        .limit(1)
        .get();
      return row?.month ?? null;
    },

    /** Unpaid workdays already stored per game month, from `fromMonth` on. */
    async unpaidFrom(playerId: string, fromMonth: string): Promise<Map<string, number>> {
      const rows = await db
        .select({ month: attendanceMonths.month, unpaid: attendanceMonths.unpaid })
        .from(attendanceMonths)
        .where(and(eq(attendanceMonths.playerId, playerId), gte(attendanceMonths.month, fromMonth)));
      return new Map(rows.map((r) => [r.month, r.unpaid]));
    },

    /**
     * Moves the bank balance by `amount` with its UPI note unless `firstMonth` is already settled,
     * so a racing Check-in cannot pay twice. Every move of one pay day must run in the same batch
     * as, and before, the payslip inserts (the guard holds for all of them or none).
     */
    moveUnlessSettled(playerId: string, firstMonth: string, amount: number, note: string): BatchItem<"sqlite"> {
      return db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} + ${amount}`, txnNote: note })
        .where(
          and(
            eq(lives.playerId, playerId),
            sql`not exists (select 1 from ${payslips} where ${payslips.playerId} = ${playerId} and ${payslips.month} = ${firstMonth})`,
          ),
        );
    },

    insertPayslip(row: PayslipRow): BatchItem<"sqlite"> {
      return db.insert(payslips).values(row).onConflictDoNothing();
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
