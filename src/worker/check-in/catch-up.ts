import {
  type CheckInSummary,
  istDateKey,
  istDaysBetween,
  type LeaveBalance,
  type MonthAttendance,
  resolveAttendance,
  rosterSeed,
  totalAttendance,
  workdaysBetween,
} from "../../shared/attendance";
import { companies } from "../../shared/companies";
import { gameDateKey, gameMonthKey, gameMonthOf } from "../../shared/jobs/game-time";
import { monthsBetween, nextMonth, payDayMoves, type SettledMonth, settleMonths } from "../../shared/pay-day";
import type { Db } from "../db";
import { runBatch } from "../db/batch";
import type { AttendanceRow } from "../db/schema";
import { economyStore } from "../economy/store";
import { checkInStore } from "./store";

const NO_LEAVE: LeaveBalance = { casual: 0, sick: 0, earned: 0 };

/**
 * Records today's Check-in, resolves every workday since the last one, and settles pay day and
 * rent for every game month that ended since the last settled one (ADR 0003, ADR 0005).
 * Idempotent: a second call on the same real day writes nothing unless new workdays started or
 * a game month ended since the first. All writes go in one batch.
 * Returns null when the Player has no Life.
 */
export async function checkIn(db: Db, playerId: string, now: number): Promise<CheckInSummary | null> {
  const store = checkInStore(db);
  const today = istDateKey(now);
  const [life, job, saved, lastVisit, lastSettled] = await Promise.all([
    store.life(playerId),
    store.job(playerId),
    store.state(playerId),
    store.lastCheckInBefore(playerId, today),
    store.lastSettledMonth(playerId),
  ]);
  if (!life) return null;

  // A cursor from another Job is stale: the new Job starts from its own first day.
  const state = saved && job && saved.jobStartedAt.getTime() === job.startedAt.getTime() ? saved : null;
  // Check-ins are needed from the first workday still to resolve (a new Job's first day).
  const cursor = state ? state.processedUntil : job?.startedAt;
  const fromDay = cursor ? istDateKey(Math.min(cursor.getTime(), now)) : today;
  const days = await store.checkInDays(playerId, fromDay);
  const firstToday = !days.has(today);
  days.add(today);

  const writes = firstToday ? [store.insertCheckIn(playerId, today, new Date(now))] : [];
  const company = job ? companies.find((c) => c.id === job.companyId) : undefined;
  let resolvedMonths: MonthAttendance[] = [];
  let jobSummary: CheckInSummary["job"] = null;
  if (job) {
    const start: AttendanceRow = state ?? {
      playerId,
      jobStartedAt: job.startedAt,
      processedUntil: job.startedAt,
      ...leftColumns(company?.leaveBalance ?? NO_LEAVE),
      leaveYear: Number(job.startedGameDate.slice(0, 4)),
    };
    const workdays = workdaysBetween(job.workSchedule, start.processedUntil.getTime(), now, rosterSeed(playerId));
    const result = resolveAttendance(
      workdays,
      days,
      { casual: start.casualLeft, sick: start.sickLeft, earned: start.earnedLeft },
      { grant: company?.leaveBalance ?? NO_LEAVE, year: start.leaveYear },
    );
    if (workdays.length > 0 || !state) {
      writes.push(
        store.saveState({
          ...start,
          processedUntil: new Date(now),
          ...leftColumns(result.balance),
          leaveYear: result.leaveYear,
        }),
      );
      for (const m of result.months) writes.push(store.addMonth(playerId, m));
    }
    resolvedMonths = result.months;
    jobSummary = {
      companyName: company?.name ?? job.companyId,
      title: job.title,
      resolved: totalAttendance(result.months),
      months: result.months,
      leaveBalance: result.balance,
    };
  }

  // Pay day and rent for each game month that has ended.
  const lifeStartedGameDate = gameDateKey(life.createdAt.getTime());
  const firstUnsettled = lastSettled ? nextMonth(lastSettled) : lifeStartedGameDate.slice(0, 7);
  const months = monthsBetween(firstUnsettled, gameMonthKey(gameMonthOf(now)));
  let settled: SettledMonth[] = [];
  if (months.length > 0) {
    // Unpaid days stored so far plus the ones resolved just now.
    const unpaid = job ? await store.unpaidFrom(playerId, months[0] as string) : new Map<string, number>();
    for (const m of resolvedMonths) unpaid.set(m.month, (unpaid.get(m.month) ?? 0) + m.unpaid);
    const leaseFrom = (await economyStore(db).leaseStarts([playerId])).get(playerId) ?? null;
    settled = settleMonths({
      leaseFrom,
      months,
      balance: life.bankBalance,
      cityId: life.cityId,
      lifeStartedGameDate,
      job: job && {
        companyId: job.companyId,
        title: job.title,
        ctc: job.ctc,
        level: job.level,
        variablePayPercent: company?.variablePayPercent ?? 0,
        startedGameDate: job.startedGameDate,
      },
      unpaidDays: unpaid,
    });
  }
  if (settled.length > 0) {
    // Salary in and rent out as separate UPI rows, month by month.
    for (const m of payDayMoves(settled)) {
      writes.push(store.moveUnlessSettled(playerId, months[0] as string, m.amount, m.note));
    }
    for (const s of settled) writes.push(store.insertPayslip({ ...s, playerId, settledAt: new Date(now) }));
  }
  await runBatch(db, writes);

  return {
    day: today,
    firstToday,
    lastVisit,
    daysAway: lastVisit ? istDaysBetween(lastVisit, today) : 0,
    job: jobSummary,
    settled: settled.map(({ month, inHand, rent, balanceAfter }) => ({ month, inHand, rent, balanceAfter })),
    bankBalance: settled.at(-1)?.balanceAfter ?? life.bankBalance,
  };
}

function leftColumns(b: LeaveBalance) {
  return { casualLeft: b.casual, sickLeft: b.sick, earnedLeft: b.earned };
}
