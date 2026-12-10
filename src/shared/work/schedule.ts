import { addGameMinutes, realToGame, startOfGameDay, weekdayOf } from "../clock";
import { type Weekday, type WorkSchedule, weekdays } from "../schema/companies";

/** A game date, e.g. { year: 2027, month: 3, day: 14 }. */
export type GameDate = { year: number; month: number; day: number };

/** "2027-03-14" */
export function dateKey(d: GameDate): string {
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}

/** The game date `days` after (or before, if negative) `d`. */
export function shiftDate(d: GameDate, days: number): GameDate {
  const t = new Date(0);
  t.setUTCFullYear(d.year, d.month - 1, d.day + days);
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

/** The game date at a real instant. */
export function dateOf(realMs: number): GameDate {
  const { year, month, day } = realToGame(realMs);
  return { year, month, day };
}

const WEEKDAY_BY_INDEX: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
export function weekdayName(d: GameDate): Weekday {
  return WEEKDAY_BY_INDEX[weekdayOf(d.year, d.month, d.day)] ?? "sun";
}

/** Whole weeks since the Unix epoch, counted from a Monday, used to rotate shifts and off days. */
function weekIndex(d: GameDate): number {
  const days = Math.floor(Date.UTC(d.year, d.month - 1, d.day) / 86_400_000);
  return Math.floor((days + 3) / 7);
}

/** Whether the Work Schedule gives the Player this game date off. Rotational off days move three steps every week. */
export function isWeekOff(schedule: WorkSchedule, d: GameDate): boolean {
  const off = schedule.weekOff;
  if (off.kind === "fixed") return off.days.includes(weekdayName(d));
  const start = (weekIndex(d) * 3) % 7;
  const index = weekdays.indexOf(weekdayName(d));
  return (index - start + 7) % 7 < off.offDaysPerWeek;
}

function minutesOf(hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * The working window on a game date, in game minutes after midnight, or null on a week-off.
 * A night shift ends after midnight, so `end` can pass 1440.
 */
export function workWindow(schedule: WorkSchedule, d: GameDate): { start: number; end: number } | null {
  if (isWeekOff(schedule, d)) return null;
  const shift =
    schedule.shiftRotation === "weekly" ? schedule.shifts[weekIndex(d) % schedule.shifts.length] : schedule.shifts[0];
  if (!shift) return null;
  const start = minutesOf(shift.start);
  const end = minutesOf(shift.end);
  return { start, end: end > start ? end : end + 1440 };
}

/**
 * Whether a real instant falls inside the Player's working hours.
 * Written for Work Items; it may be unified with the attendance helper (Check-in, #19).
 */
export function isWithinWorkingHours(schedule: WorkSchedule, realMs: number): boolean {
  const today = dateOf(realMs);
  for (const day of [shiftDate(today, -1), today]) {
    const window = workWindow(schedule, day);
    if (!window) continue;
    const midnight = startOfGameDay(day.year, day.month, day.day);
    if (realMs >= addGameMinutes(midnight, window.start) && realMs < addGameMinutes(midnight, window.end)) return true;
  }
  return false;
}
