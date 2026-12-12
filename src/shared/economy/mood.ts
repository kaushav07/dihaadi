import { HAGGLE_MOOD_DAILY } from "../haggle";
import type { StreetEventId } from "../seasons/events";
import type { Animal } from "../world/animals";
import { addMood, type MoodRecord } from "./family";

/**
 * What mood does. There is one mood, the 0-100 value in the economy document (family calls,
 * moving house, boss events and street fun all move it). It changes work gently: from
 * {@link MOOD_HIGH} up a task goes 5% better and Energy drains 10% slower; at {@link MOOD_LOW} or
 * under, 5% worse and 10% faster.
 */
export const MOOD_HIGH = 80;
export const MOOD_LOW = 35;
export const MOOD_WORK_BONUS = 0.05;

/** Work quality multiplied by this: 1.05 in a great mood, 0.95 in a low one, else 1. */
export function moodWorkFactor(mood: number): number {
  if (mood >= MOOD_HIGH) return 1 + MOOD_WORK_BONUS;
  if (mood <= MOOD_LOW) return 1 - MOOD_WORK_BONUS;
  return 1;
}

/** How much faster Energy drains: 0.9 in a great mood, 1.1 in a low one, else 1. */
export const MOOD_ENERGY_EFFECT = 0.1;
export function moodEnergyFactor(mood: number): number {
  if (mood >= MOOD_HIGH) return 1 - MOOD_ENERGY_EFFECT;
  if (mood <= MOOD_LOW) return 1 + MOOD_ENERGY_EFFECT;
  return 1;
}

/** A task's quality (0-100) after mood. */
export function withMood(quality: number, mood: number): number {
  return Math.min(100, Math.max(0, Math.round(quality * moodWorkFactor(mood))));
}

/** The HUD's mood mark: only a mood worth showing gets one. */
export function moodBadge(mood: number): { label: string; emoji: string } | null {
  if (mood >= MOOD_HIGH) return { label: "Mast", emoji: "😄" };
  if (mood <= MOOD_LOW) return { label: "Udaas", emoji: "😔" };
  return null;
}

/** Street events that lift the mood when joined in, and by how much. Once a game day each. */
export const MOOD_EVENTS: Partial<Record<StreetEventId, number>> = {
  baraat: 20,
  magician: 6,
  cricket: 6,
  kirtan: 4,
};

/** Joins in a street event on game day `dayKey`: the new mood record and the day log, or null if not today. */
export function joinEvent(
  record: MoodRecord | null,
  log: Readonly<Record<string, string>>,
  event: StreetEventId,
  dayKey: string,
  now: number,
): { mood: MoodRecord; log: Record<string, string>; delta: number } | null {
  const delta = MOOD_EVENTS[event];
  if (delta === undefined || log[event] === dayKey) return null;
  return { mood: addMood(record, delta, now), log: { ...log, [event]: dayKey }, delta };
}

/** What the street's animals do for the mood, by animal and act: the lift their lines promise. */
export const ANIMAL_MOOD: Readonly<Partial<Record<Animal, Partial<Record<"pet" | "feed", number>>>>> = {
  dog: { pet: 2 },
  cat: { pet: 1 },
  cow: { pet: 2, feed: 3 },
  pigeon: { feed: 1 },
  monkey: { feed: 1 },
};

/** The most animals that lift the mood in one game day: a street full of dogs is lovely, not a cure. */
export const ANIMAL_MOOD_DAILY = 6;

/** Log key prefix for animals, so a day's log can be pruned without touching street events. */
const ANIMAL_KEY = "animal:";

/**
 * Petting or feeding one animal (`who` names it: street, kind and which one) on game day `dayKey`:
 * a small mood lift, once per animal per game day and for at most {@link ANIMAL_MOOD_DAILY} animals
 * a day. Earlier days' animals drop out of the log. Null when there is no lift (wrong act for the
 * animal, already done today, or the day's lot used up).
 */
export function petAnimal(
  record: MoodRecord | null,
  log: Readonly<Record<string, string>>,
  animal: Animal,
  act: "pet" | "feed",
  who: string,
  dayKey: string,
  now: number,
): { mood: MoodRecord; log: Record<string, string>; delta: number } | null {
  const delta = ANIMAL_MOOD[animal]?.[act];
  if (delta === undefined) return null;
  const kept = Object.fromEntries(
    Object.entries(log).filter(([key, day]) => !key.startsWith(ANIMAL_KEY) || day === dayKey),
  );
  const key = `${ANIMAL_KEY}${who}`;
  if (kept[key] === dayKey) return null;
  const today = Object.keys(kept).filter((k) => k.startsWith(ANIMAL_KEY)).length;
  if (today >= ANIMAL_MOOD_DAILY) return null;
  return { mood: addMood(record, delta, now), log: { ...kept, [key]: dayKey }, delta };
}

/**
 * Treats that lift the mood where they are had, by place, and by how much: an ice cream on the
 * India Gate lawns is nice any day and lovely on a Sunday, with the whole city out on the grass.
 */
export const TREAT_MOOD = {
  "india-gate": { everyday: 3, sunday: 8 },
} as const;
export type TreatPlace = keyof typeof TREAT_MOOD;

/** Log key prefix for treats, beside street events and animals in the day's log. */
const TREAT_KEY = "treat:";

/**
 * Having a treat at `where` on game day `dayKey`: the lift, once a game day per place (a second
 * cone is still a cone, but not a second lift). Null when it already lifted today.
 */
export function enjoyTreat(
  record: MoodRecord | null,
  log: Readonly<Record<string, string>>,
  where: TreatPlace,
  sunday: boolean,
  dayKey: string,
  now: number,
): { mood: MoodRecord; log: Record<string, string>; delta: number } | null {
  const key = `${TREAT_KEY}${where}`;
  if (log[key] === dayKey) return null;
  const delta = sunday ? TREAT_MOOD[where].sunday : TREAT_MOOD[where].everyday;
  return { mood: addMood(record, delta, now), log: { ...log, [key]: dayKey }, delta };
}

/** Log key prefix for haggles won, so a day's log can be pruned without touching anything else. */
const HAGGLE_KEY = "haggle:";

/**
 * A haggle won on game day `dayKey` worth `delta` mood (shared/haggle.ts `haggleMood`): the lift,
 * for at most {@link HAGGLE_MOOD_DAILY} haggles a day. Null when there is no lift (nothing to
 * lift, or the day's lot used up). `n` tells one haggle from another the same day.
 */
export function haggleLift(
  record: MoodRecord | null,
  log: Readonly<Record<string, string>>,
  delta: number,
  n: string,
  dayKey: string,
  now: number,
): { mood: MoodRecord; log: Record<string, string>; delta: number } | null {
  if (delta <= 0) return null;
  const kept = Object.fromEntries(
    Object.entries(log).filter(([key, day]) => !key.startsWith(HAGGLE_KEY) || day === dayKey),
  );
  const today = Object.keys(kept).filter((k) => k.startsWith(HAGGLE_KEY)).length;
  if (today >= HAGGLE_MOOD_DAILY) return null;
  return { mood: addMood(record, delta, now), log: { ...kept, [`${HAGGLE_KEY}${n}`]: dayKey }, delta };
}
