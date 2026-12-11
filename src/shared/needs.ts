import {
  daysInMonth,
  MONTHS_PER_YEAR,
  MS_PER_GAME_MINUTE,
  REAL_DAY_MS,
  WORLD_EPOCH_GAME_YEAR,
  WORLD_EPOCH_REAL_MS,
} from "./clock";
import { ENERGY_DRAIN, seasonOf } from "./seasons/season";

/**
 * Bhookh (how fed the Player is) and Energy, each 0 to 100. They are stored with the instant
 * they were last set and worked out on read (ADR 0005: no server ticks): both run down with
 * the World Clock, food fills them back up, chai and coffee mostly Energy.
 */
export type Needs = { bhookh: number; energy: number };

/** Stored needs: the values at `at` (real ms). */
export type NeedsRecord = Needs & { at: number };

export const NEEDS_MAX = 100;
/** A new Life starts having had breakfast. */
export const NEEDS_START: Needs = { bhookh: 70, energy: 80 };
/** Points lost per World Clock hour: empty in 20 game hours (Bhookh) and 25 (Energy). */
export const DECAY_PER_GAME_HOUR: Needs = { bhookh: 5, energy: 4 };
/** Below this a need is "low": the HUD warns and work goes a little worse. */
export const LOW_NEED = 25;

const floorDiv = (a: number, b: number) => Math.floor(a / b);
const floorMod = (a: number, b: number) => ((a % b) + b) % b;

/**
 * World Clock minutes between two real instants (0 if `to` is not after `from`). A game month
 * is always one real day, so game time runs `daysInMonth` times faster than real time.
 */
export function gameMinutesBetween(from: number, to: number): number {
  return weightedGameMinutes(from, to, () => 1);
}

/**
 * World Clock minutes between two real instants, each game month's minutes counted `weight`
 * times (the season's pull on Energy). Months are whole real days, so this steps month by month.
 */
function weightedGameMinutes(from: number, to: number, weight: (month: number, day: number) => number): number {
  let t = from;
  let gameMs = 0;
  while (t < to) {
    const monthIndex = floorDiv(t - WORLD_EPOCH_REAL_MS, REAL_DAY_MS);
    const year = WORLD_EPOCH_GAME_YEAR + floorDiv(monthIndex, MONTHS_PER_YEAR);
    const month = floorMod(monthIndex, MONTHS_PER_YEAR) + 1;
    const monthStart = WORLD_EPOCH_REAL_MS + monthIndex * REAL_DAY_MS;
    const monthEnd = monthStart + REAL_DAY_MS;
    const dim = daysInMonth(year, month);
    // February turns from winter to spring mid-month, so weigh by the game day inside the month.
    const dayEnd =
      monthStart + Math.ceil((REAL_DAY_MS / dim) * (Math.floor(((t - monthStart) * dim) / REAL_DAY_MS) + 1));
    const until = Math.min(to, monthEnd, Math.max(dayEnd, t + 1));
    const day = Math.floor(((t - monthStart) * dim) / REAL_DAY_MS) + 1;
    gameMs += (until - t) * dim * weight(month, day);
    t = until;
  }
  return gameMs / MS_PER_GAME_MINUTE;
}

/** World Clock minutes of Energy drain between two instants: summer minutes count extra. */
export function energyMinutesBetween(from: number, to: number): number {
  return weightedGameMinutes(from, to, (month, day) => ENERGY_DRAIN[seasonOf({ month, day })]);
}

const clamp = (n: number) => Math.max(0, Math.min(NEEDS_MAX, Math.round(n)));

/**
 * The needs at `now`, run down from the stored values; a Player with none stored starts fresh.
 * `energyFactor` scales Energy's drain (mood: see moodEnergyFactor).
 */
export function needsAt(record: NeedsRecord | null, now: number, energyFactor = 1): Needs {
  if (!record) return { ...NEEDS_START };
  const hours = gameMinutesBetween(record.at, now) / 60;
  // Summer's heat tires you out faster (ENERGY_DRAIN); food keeps the same pace all year.
  const energyHours = energyMinutesBetween(record.at, now) / 60;
  return {
    bhookh: clamp(record.bhookh - DECAY_PER_GAME_HOUR.bhookh * hours),
    energy: clamp(record.energy - DECAY_PER_GAME_HOUR.energy * energyHours * energyFactor),
  };
}

/** The needs after eating or drinking something, kept within 0-100. */
export function eat(needs: Needs, food: { bhookh: number; energy: number }): Needs {
  return { bhookh: clamp(needs.bhookh + food.bhookh), energy: clamp(needs.energy + food.energy) };
}

export type NeedsMood = "ok" | "hungry" | "tired" | "both";

/** How the Player feels: fine, or low on one need or both. */
export function moodOf(needs: Needs): NeedsMood {
  const hungry = needs.bhookh < LOW_NEED;
  const tired = needs.energy < LOW_NEED;
  if (hungry && tired) return "both";
  if (hungry) return "hungry";
  if (tired) return "tired";
  return "ok";
}

/**
 * The gentle cost of being low: Work Item quality loses this many points (out of 100) when
 * hungry or tired, twice when both. Never more than a nudge.
 */
export function workPenalty(needs: Needs): number {
  const mood = moodOf(needs);
  return mood === "ok" ? 0 : mood === "both" ? 8 : 4;
}
