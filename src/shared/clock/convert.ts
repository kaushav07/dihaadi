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
