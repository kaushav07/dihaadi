import { shiftOn } from "../attendance";
import { addGameMinutes, realToGame, startOfGameDay, weekdayOf } from "../clock";
import type { Weekday, WorkSchedule } from "../schema/companies";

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

/**
 * Whether the Work Schedule gives the Player this game date off. Week-offs and shift rotation come from
 * `shiftOn` in `../attendance`, so Work Items arrive on exactly the workdays Attendance counts.
 * `seed` is the Player's roster seed (`rosterSeed`).
 */
export function isWeekOff(schedule: WorkSchedule, d: GameDate, seed = 0): boolean {
  return shiftOn(schedule, d, seed) === null;
}

function minutesOf(hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * The working window on a game date, in game minutes after midnight, or null on a week-off.
 * A night shift ends after midnight, so `end` can pass 1440.
 */
export function workWindow(schedule: WorkSchedule, d: GameDate, seed = 0): { start: number; end: number } | null {
  const shift = shiftOn(schedule, d, seed);
  if (!shift) return null;
  const start = minutesOf(shift.start);
  const end = minutesOf(shift.end);
  return { start, end: end > start ? end : end + 1440 };
}

/**
 * Whether a real instant falls inside the Player's working hours.
 */
export function isWithinWorkingHours(schedule: WorkSchedule, realMs: number, seed = 0): boolean {
  const today = dateOf(realMs);
  for (const day of [shiftDate(today, -1), today]) {
    const window = workWindow(schedule, day, seed);
    if (!window) continue;
    const midnight = startOfGameDay(day.year, day.month, day.day);
    if (realMs >= addGameMinutes(midnight, window.start) && realMs < addGameMinutes(midnight, window.end)) return true;
  }
  return false;
}
