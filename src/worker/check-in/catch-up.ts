import {
  type CheckInSummary,
  istDateKey,
  istDaysBetween,
  type LeaveBalance,
  resolveAttendance,
  rosterSeed,
  totalAttendance,
  workdaysBetween,
} from "../../shared/attendance";
import { companies } from "../../shared/companies";
import type { Db } from "../db";
import { runBatch } from "../db/batch";
import type { AttendanceRow } from "../db/schema";
import { checkInStore } from "./store";

const NO_LEAVE: LeaveBalance = { casual: 0, sick: 0, earned: 0 };

/**
 * Records today's Check-in and resolves every workday since the last one (ADR 0003, ADR 0005).
 * Idempotent: a second call on the same real day writes nothing unless new workdays started
 * since the first. Reads a handful of rows; writes one row per touched game month plus two.
 * Returns null when the Player has no Life.
 */
export async function checkIn(db: Db, playerId: string, now: number): Promise<CheckInSummary | null> {
  const store = checkInStore(db);
  const today = istDateKey(now);
  const [hasLife, job, saved, lastVisit] = await Promise.all([
    store.hasLife(playerId),
    store.job(playerId),
    store.state(playerId),
    store.lastCheckInBefore(playerId, today),
  ]);
  if (!hasLife) return null;

  // A cursor from another Job is stale: the new Job starts from its own first day.
  const state = saved && job && saved.jobStartedAt.getTime() === job.startedAt.getTime() ? saved : null;
  // Check-ins are needed from the first workday still to resolve (a new Job's first day).
  const cursor = state ? state.processedUntil : job?.startedAt;
  const fromDay = cursor ? istDateKey(Math.min(cursor.getTime(), now)) : today;
  const days = await store.checkInDays(playerId, fromDay);
  const firstToday = !days.has(today);
  days.add(today);

  const writes = firstToday ? [store.insertCheckIn(playerId, today, new Date(now))] : [];
  let jobSummary: CheckInSummary["job"] = null;
  if (job) {
    const company = companies.find((c) => c.id === job.companyId);
    const start: AttendanceRow = state ?? {
      playerId,
      jobStartedAt: job.startedAt,
      processedUntil: job.startedAt,
      ...leftColumns(company?.leaveBalance ?? NO_LEAVE),
    };
    const from = start.processedUntil.getTime();
    const workdays = workdaysBetween(job.workSchedule, from, now, rosterSeed(playerId));
    const result = resolveAttendance(workdays, days, {
      casual: start.casualLeft,
      sick: start.sickLeft,
      earned: start.earnedLeft,
    });
    if (workdays.length > 0 || !state) {
      writes.push(store.saveState({ ...start, processedUntil: new Date(now), ...leftColumns(result.balance) }));
      for (const m of result.months) writes.push(store.addMonth(playerId, m));
    }
    jobSummary = {
      companyName: company?.name ?? job.companyId,
      title: job.title,
      resolved: totalAttendance(result.months),
      months: result.months,
      leaveBalance: result.balance,
    };
  }
  await runBatch(db, writes);

  return {
    day: today,
    firstToday,
    lastVisit,
    daysAway: lastVisit ? istDaysBetween(lastVisit, today) : 0,
    job: jobSummary,
  };
}

function leftColumns(b: LeaveBalance) {
  return { casualLeft: b.casual, sickLeft: b.sick, earnedLeft: b.earned };
}
