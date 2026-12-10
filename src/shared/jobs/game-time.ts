import { gameToReal, realToGame } from "../clock";

/** A game month, e.g. { year: 2027, month: 3 }. */
export type GameMonth = { year: number; month: number };

export function gameMonthOf(realMs: number): GameMonth {
  const { year, month } = realToGame(realMs);
  return { year, month };
}

/** "2027-03" */
export function gameMonthKey(m: GameMonth): string {
  return `${m.year}-${String(m.month).padStart(2, "0")}`;
}

export function parseGameMonthKey(key: string): GameMonth | null {
  const match = /^(\d{4})-(\d{2})$/.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? { year, month } : null;
}

/** "2027-03-14" for the game date at a real instant. */
export function gameDateKey(realMs: number): string {
  const t = realToGame(realMs);
  return `${gameMonthKey(t)}-${String(t.day).padStart(2, "0")}`;
}

function calendarDays(year: number, month: number, day: number): number {
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  return d.getTime() / 86_400_000;
}

/**
 * The real instant `days` game days after `realMs`, at the same game time of day (to the minute).
 * Crosses game months correctly, so 3 game days is about 2.3 real hours in a 31-day month.
 */
export function addGameDays(realMs: number, days: number): number {
  const t = realToGame(realMs);
  const d = new Date(0);
  d.setUTCFullYear(t.year, t.month - 1, t.day + days);
  return gameToReal({
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: t.hour,
    minute: t.minute,
  });
}

/** Whole game days from `fromMs` to `toMs` (0 if `toMs` is earlier). */
export function gameDaysBetween(fromMs: number, toMs: number): number {
  if (toMs <= fromMs) return 0;
  const at = (ms: number) => {
    const t = realToGame(ms);
    return calendarDays(t.year, t.month, t.day) + (t.hour * 60 + t.minute) / 1440;
  };
  return Math.floor(at(toMs) - at(fromMs) + 1e-9);
}
