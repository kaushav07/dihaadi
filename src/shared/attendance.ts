import { gameToReal, realToGame, weekdayOf } from "./clock";
import { hashSeed } from "./jobs/random";
import { type WorkSchedule, weekdays } from "./schema/companies";
import { officeDayOn } from "./seasons/festivals";

/**
 * Attendance: which of a Job's workdays the Player was present for (ADR 0003).
 *
 * A Check-in is counted per real day, and a real day is an IST calendar date (UTC+05:30, no
 * daylight saving), because Dihaadi is played in India: "today" means the Player's today.
 * A workday belongs to the real day on which its shift starts, so a night shift that starts
 * at 21:30 on a Friday is Friday's workday even though it ends on Saturday.
 *
 * Everything here is pure and computed from timestamps; nothing runs while the Player is away.
 */

export const IST_OFFSET_MS = 5.5 * 3_600_000;
const DAY_MS = 86_400_000;

/** The real day (IST date) of a real instant, "YYYY-MM-DD". */
export function istDateKey(realMs: number): string {
  return new Date(realMs + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The real instant an IST date begins (IST midnight). */
export function istDayStart(key: string): number {
  return Date.parse(`${key}T00:00:00Z`) - IST_OFFSET_MS;
}

/** Whole real days between two IST dates (0 when `to` is not later). */
export function istDaysBetween(from: string, to: string): number {
  return Math.max(0, Math.round((istDayStart(to) - istDayStart(from)) / DAY_MS));
}

export type LeaveBalance = { casual: number; sick: number; earned: number };
export type LeaveType = keyof LeaveBalance;

/**
 * The order missed workdays draw on the Leave Balance: casual first, then earned, then sick.
 * Sick leave goes last because it is the one HR wants a medical certificate for.
 */
export const LEAVE_ORDER: readonly LeaveType[] = ["casual", "earned", "sick"];

/** One workday of a Job: a game date with a shift. */
export type Workday = {
  /** Game date, "YYYY-MM-DD". */
  date: string;
  /** Game month, "YYYY-MM". */
  month: string;
  shift: string;
  /** Real instant the shift starts. */
  startsAt: number;
  /** The real day (IST date) the workday belongs to. */
  realDay: string;
  wfh: boolean;
};

/** Days since 1970-01-01 of a calendar date (the game calendar is Gregorian). */
function dayNumber(year: number, month: number, day: number): number {
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  return Math.round(d.getTime() / DAY_MS);
}

/** Monday-based week number of a calendar day number (1970-01-05 was a Monday). */
function weekOf(dayNum: number): number {
  return Math.floor((dayNum + 3) / 7);
}

/** A seed that spreads Players across a rotational roster; stable per Player. */
export function rosterSeed(playerId: string): number {
  return hashSeed(`roster:${playerId}`) % 7;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * The shift worked on a game date, or null on a week-off.
 * Rotational week-offs: `offDaysPerWeek` consecutive days off, starting on a weekday that moves
 * one day later every week, offset per Player by `seed`. Weekly shift rotation moves the Player
 * to the next shift each Monday.
 */
export function shiftOn(
  schedule: WorkSchedule,
  date: { year: number; month: number; day: number },
  seed: number,
): { name: string; start: string; end: string } | null {
  const dayNum = dayNumber(date.year, date.month, date.day);
  const week = weekOf(dayNum);
  const weekdayIndex = (weekdayOf(date.year, date.month, date.day) + 6) % 7; // mon = 0
  const weekOff = schedule.weekOff;
  if (weekOff.kind === "fixed") {
    const name = weekdays[weekdayIndex];
    if (name && weekOff.days.includes(name)) return null;
  } else {
    const first = (seed + week) % 7;
    const offset = (weekdayIndex - first + 7) % 7;
    if (offset < weekOff.offDaysPerWeek) return null;
  }
  // Festivals: a holiday is a day off for everyone; on a half-day the office shuts at half time.
  const festive = officeDayOn(date);
  if (festive === "holiday") return null;
  const shifts = schedule.shifts;
  const index = schedule.shiftRotation === "weekly" ? (week + seed) % shifts.length : 0;
  const shift = shifts[index] ?? shifts[0];
  if (!shift) return null;
  if (festive === "half-day") return { name: shift.name, start: shift.start, end: halfDayEnd(shift.start, shift.end) };
  return { name: shift.name, start: shift.start, end: shift.end };
}

/** When a shift ends on a festival half-day: halfway through it (a night shift wraps past midnight). */
export function halfDayEnd(start: string, end: string): string {
  const mins = (hhmm: string) => {
    const [h = 0, m = 0] = hhmm.split(":").map(Number);
    return h * 60 + m;
  };
  const from = mins(start);
  let to = mins(end);
  if (to <= from) to += 1440;
  const half = (from + Math.floor((to - from) / 2)) % 1440;
  return `${pad(Math.floor(half / 60))}:${pad(half % 60)}`;
}

/** Every workday whose shift starts in [fromMs, toMs), in order. */
export function workdaysBetween(schedule: WorkSchedule, fromMs: number, toMs: number, seed: number): Workday[] {
  if (toMs <= fromMs) return [];
  const first = realToGame(fromMs);
  const last = realToGame(toMs);
  const cursor = new Date(0);
  cursor.setUTCFullYear(first.year, first.month - 1, first.day);
  const end = dayNumber(last.year, last.month, last.day);
  const out: Workday[] = [];
  while (Math.round(cursor.getTime() / DAY_MS) <= end) {
    const date = { year: cursor.getUTCFullYear(), month: cursor.getUTCMonth() + 1, day: cursor.getUTCDate() };
    const shift = shiftOn(schedule, date, seed);
    if (shift) {
      const [hour = 0, minute = 0] = shift.start.split(":").map(Number);
      const startsAt = gameToReal({ ...date, hour, minute });
      if (startsAt >= fromMs && startsAt < toMs) {
        const weekday = weekdays[(weekdayOf(date.year, date.month, date.day) + 6) % 7];
        out.push({
          date: `${date.year}-${pad(date.month)}-${pad(date.day)}`,
          month: `${date.year}-${pad(date.month)}`,
          shift: shift.name,
          startsAt,
          realDay: istDateKey(startsAt),
          wfh: weekday !== undefined && schedule.wfhDays.includes(weekday),
        });
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

/** Whether the Player was present for a workday: they Checked in on its real day. */
export function isPresent(workday: Pick<Workday, "realDay">, checkInDays: ReadonlySet<string>): boolean {
  return checkInDays.has(workday.realDay);
}

/**
 * How a workday turned out. "present" workdays had any unplayed work done at an average level;
 * the others are leave of one type or unpaid.
 */
export type Outcome = "present" | LeaveType | "unpaid";

/** What happened in one game month, as stored per Player per month. */
export type MonthAttendance = {
  month: string;
  present: number;
  casual: number;
  sick: number;
  earned: number;
  unpaid: number;
};

export type AttendanceResult = {
  days: { workday: Workday; outcome: Outcome }[];
  months: MonthAttendance[];
  balance: LeaveBalance;
  /** The game year the balance belongs to. */
  leaveYear: number;
};

/** Earned leave carries forward up to this many years' worth; the rest lapses. */
export const EARNED_CARRY_YEARS = 2;

/**
 * The Leave Balance at the start of a new game year: casual and sick reset to the Company's
 * yearly allowance, earned leave adds its allowance and carries forward up to a cap.
 */
export function accrueLeave(balance: LeaveBalance, grant: LeaveBalance): LeaveBalance {
  return {
    casual: grant.casual,
    sick: grant.sick,
    earned: Math.min(balance.earned + grant.earned, grant.earned * EARNED_CARRY_YEARS),
  };
}

/**
 * Resolves workdays in order: present when Checked in, otherwise the next leave in LEAVE_ORDER
 * that has days left, otherwise unpaid. The first workday of each new game year after
 * `accrual.year` accrues that year's leave first. Returns the remaining Leave Balance and
 * per-month totals.
 */
export function resolveAttendance(
  workdays: readonly Workday[],
  checkInDays: ReadonlySet<string>,
  balance: LeaveBalance,
  accrual?: { grant: LeaveBalance; year: number },
): AttendanceResult {
  let left = { ...balance };
  let leaveYear = accrual?.year ?? 0;
  const months = new Map<string, MonthAttendance>();
  const days: AttendanceResult["days"] = [];
  for (const workday of workdays) {
    const year = Number(workday.date.slice(0, 4));
    if (accrual && year > leaveYear) {
      left = accrueLeave(left, accrual.grant);
      leaveYear = year;
    }
    let outcome: Outcome = "unpaid";
    if (isPresent(workday, checkInDays)) outcome = "present";
    else {
      const type = LEAVE_ORDER.find((t) => left[t] > 0);
      if (type) {
        left[type] -= 1;
        outcome = type;
      }
    }
    days.push({ workday, outcome });
    let m = months.get(workday.month);
    if (!m) {
      m = { month: workday.month, present: 0, casual: 0, sick: 0, earned: 0, unpaid: 0 };
      months.set(workday.month, m);
    }
    m[outcome] += 1;
  }
  return { days, months: [...months.values()], balance: left, leaveYear };
}

/** Totals across months. */
export function totalAttendance(months: readonly MonthAttendance[]): Omit<MonthAttendance, "month"> {
  const t = { present: 0, casual: 0, sick: 0, earned: 0, unpaid: 0 };
  for (const m of months) {
    t.present += m.present;
    t.casual += m.casual;
    t.sick += m.sick;
    t.earned += m.earned;
    t.unpaid += m.unpaid;
  }
  return t;
}

/** What `POST /api/check-in` answers: this real day's Check-in and what happened since the last visit. */
export type CheckInSummary = {
  /** Today's real day (IST date). */
  day: string;
  /** True on the first Check-in of this real day. */
  firstToday: boolean;
  /** The last real day before today with a Check-in, or null on a first visit. */
  lastVisit: string | null;
  /** Real days between the last visit and today. */
  daysAway: number;
  /** Null when the Player has no Job: with no Job, nothing is lost. */
  job: {
    companyName: string;
    title: string;
    /** Workdays resolved by this Check-in, in total and per game month. */
    resolved: Omit<MonthAttendance, "month">;
    months: MonthAttendance[];
    leaveBalance: LeaveBalance;
  } | null;
  /** Game months settled by this Check-in (pay day and rent), oldest first. */
  settled: { month: string; inHand: number; rent: number; balanceAfter: number }[];
  bankBalance: number;
};
