import { daysInMonth, weekdayOf } from "./calendar";
import {
  GAME_HOURS_PER_DAY,
  GAME_MINUTES_PER_HOUR,
  GAME_MS_PER_DAY,
  MONTHS_PER_YEAR,
  REAL_DAY_MS,
  WORLD_EPOCH_GAME_YEAR,
  WORLD_EPOCH_REAL_MS,
} from "./constants";

export interface GameTime {
  year: number;
  /** 1-12 */
  month: number;
  /** 1-31 */
  day: number;
  /** 0-23 */
  hour: number;
  /** 0-59 */
  minute: number;
  /** 0 = Sunday ... 6 = Saturday */
  weekday: number;
}

export const MS_PER_GAME_HOUR = GAME_MS_PER_DAY / GAME_HOURS_PER_DAY;
export const MS_PER_GAME_MINUTE = MS_PER_GAME_HOUR / GAME_MINUTES_PER_HOUR;

function floorDiv(a: number, b: number): number {
  return Math.floor(a / b);
}

function floorMod(a: number, b: number): number {
  return ((a % b) + b) % b;
}

/**
 * Real instant to game date and time. Each real day is one whole game month
 * whatever its length, so a game day lasts 24h / daysInMonth of real time.
 */
export function realToGame(realMs: number): GameTime {
  const monthIndex = floorDiv(realMs - WORLD_EPOCH_REAL_MS, REAL_DAY_MS);
  const year = WORLD_EPOCH_GAME_YEAR + floorDiv(monthIndex, MONTHS_PER_YEAR);
  const month = floorMod(monthIndex, MONTHS_PER_YEAR) + 1;
  const dim = daysInMonth(year, month);
  const realIntoMonth = floorMod(realMs - WORLD_EPOCH_REAL_MS, REAL_DAY_MS);
  // Game ms into the month: exact integer scaling by the month's day count.
  const gameIntoMonth = realIntoMonth * dim;
  const dayIndex = floorDiv(gameIntoMonth, GAME_MS_PER_DAY);
  const intoDay = gameIntoMonth - dayIndex * GAME_MS_PER_DAY;
  const day = dayIndex + 1;
  return {
    year,
    month,
    day,
    hour: floorDiv(intoDay, MS_PER_GAME_HOUR),
    minute: floorDiv(floorMod(intoDay, MS_PER_GAME_HOUR), MS_PER_GAME_MINUTE),
    weekday: weekdayOf(year, month, day),
  };
}

/** Real timestamp of the start of a game month (`month` is 1-12). */
export function startOfGameMonth(year: number, month: number): number {
  daysInMonth(year, month);
  const monthIndex = (year - WORLD_EPOCH_GAME_YEAR) * MONTHS_PER_YEAR + (month - 1);
  return WORLD_EPOCH_REAL_MS + monthIndex * REAL_DAY_MS;
}

/** Real milliseconds one game day lasts in the given game month. */
export function realMsPerGameDay(year: number, month: number): number {
  return REAL_DAY_MS / daysInMonth(year, month);
}

/** Real milliseconds one game hour lasts in the given game month. */
export function realMsPerGameHour(year: number, month: number): number {
  return realMsPerGameDay(year, month) / GAME_HOURS_PER_DAY;
}

/** Real timestamp of the start of a game day. */
export function startOfGameDay(year: number, month: number, day: number): number {
  const dim = daysInMonth(year, month);
  if (day < 1 || day > dim) {
    throw new RangeError(`day must be 1-${dim}, got ${day}`);
  }
  return startOfGameMonth(year, month) + (day - 1) * realMsPerGameDay(year, month);
}

/**
 * Inverse of `realToGame`: the earliest real timestamp at which the clock
 * shows this game time. Rounds up to a whole millisecond, so
 * `realToGame(gameToReal(t))` equals `t` for any valid minute-precision time.
 */
export function gameToReal(t: Omit<GameTime, "weekday">): number {
  const dim = daysInMonth(t.year, t.month);
  if (t.day < 1 || t.day > dim) {
    throw new RangeError(`day must be 1-${dim}, got ${t.day}`);
  }
  const gameIntoMonth = (t.day - 1) * GAME_MS_PER_DAY + t.hour * MS_PER_GAME_HOUR + t.minute * MS_PER_GAME_MINUTE;
  return startOfGameMonth(t.year, t.month) + Math.ceil(gameIntoMonth / dim);
}

/**
 * The real timestamp `minutes` game minutes after `realMs`. Game time runs at a
 * different real speed in each game month (a month is always one real day), so
 * a span that crosses a month boundary is stepped month by month. Rounds up to
 * a whole millisecond.
 */
export function addGameMinutes(realMs: number, minutes: number): number {
  if (minutes < 0) throw new RangeError(`minutes must not be negative, got ${minutes}`);
  let t = realMs;
  let gameMsLeft = minutes * MS_PER_GAME_MINUTE;
  for (;;) {
    const monthIndex = floorDiv(t - WORLD_EPOCH_REAL_MS, REAL_DAY_MS);
    const year = WORLD_EPOCH_GAME_YEAR + floorDiv(monthIndex, MONTHS_PER_YEAR);
    const month = floorMod(monthIndex, MONTHS_PER_YEAR) + 1;
    const dim = daysInMonth(year, month);
    const monthEnd = WORLD_EPOCH_REAL_MS + (monthIndex + 1) * REAL_DAY_MS;
    // Game ms that still fit before this month ends.
    const capacity = (monthEnd - t) * dim;
    if (gameMsLeft <= capacity) return t + Math.ceil(gameMsLeft / dim);
    gameMsLeft -= capacity;
    t = monthEnd;
  }
}

/**
 * Game minutes between two real instants (0 if `toMs` is not after `fromMs`), the inverse of
 * {@link addGameMinutes}: stepped month by month, as each game month runs at its own speed.
 */
export function gameMinutesBetween(fromMs: number, toMs: number): number {
  let t = fromMs;
  let gameMs = 0;
  while (t < toMs) {
    const monthIndex = floorDiv(t - WORLD_EPOCH_REAL_MS, REAL_DAY_MS);
    const year = WORLD_EPOCH_GAME_YEAR + floorDiv(monthIndex, MONTHS_PER_YEAR);
    const month = floorMod(monthIndex, MONTHS_PER_YEAR) + 1;
    const monthEnd = WORLD_EPOCH_REAL_MS + (monthIndex + 1) * REAL_DAY_MS;
    const end = Math.min(monthEnd, toMs);
    gameMs += (end - t) * daysInMonth(year, month);
    t = end;
  }
  // A game second of slack: real ms are whole, so an instant from gameToReal can sit a hair early.
  return Math.floor((gameMs + 1000) / MS_PER_GAME_MINUTE);
}
