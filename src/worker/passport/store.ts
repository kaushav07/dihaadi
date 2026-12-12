import { and, count, eq, isNotNull } from "drizzle-orm";
import type { Db } from "../db";
import { friendPlans, friendships, jobs, payslips, players } from "../db/schema";

/** D1 reads the Delhi Passport needs beyond the economy document and collection stamps. */
export function passportStore(db: Db) {
  return {
    /** Payslips paid while holding a Job. */
    async salaries(playerId: string): Promise<number> {
      const row = await db
        .select({ n: count() })
        .from(payslips)
        .where(and(eq(payslips.playerId, playerId), isNotNull(payslips.companyId)))
        .get();
      return row?.n ?? 0;
    },

    async friendPoints(playerId: string): Promise<number[]> {
      const rows = await db
        .select({ points: friendships.points })
        .from(friendships)
        .where(eq(friendships.playerId, playerId))
        .all();
      return rows.map((r) => r.points);
    },

    /** Weekend plan templates turned up for (plan ids are `<template>@<saturday>`). */
    async plansDone(playerId: string): Promise<Set<string>> {
      const rows = await db
        .select({ id: friendPlans.planId })
        .from(friendPlans)
        .where(and(eq(friendPlans.playerId, playerId), eq(friendPlans.status, "done")))
        .all();
      return new Set(rows.map((r) => r.id.split("@")[0] as string));
    },

    async name(playerId: string): Promise<string> {
      const row = await db.select({ name: players.name }).from(players).where(eq(players.id, playerId)).get();
      return row?.name ?? "Dilliwala";
    },

    async job(playerId: string): Promise<{ title: string; ctc: number } | null> {
      const row = await db
        .select({ title: jobs.title, ctc: jobs.ctc })
        .from(jobs)
        .where(eq(jobs.playerId, playerId))
        .get();
      return row ?? null;
    },
  };
}
