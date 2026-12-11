import type { StreetEventId } from "../seasons/events";
import { addMood, type MoodRecord } from "./family";

/**
 * What mood does. There is one mood, the 0-100 value in the economy document (family calls,
 * moving house, boss events and street fun all move it). It changes work gently: from
 * {@link MOOD_HIGH} up a task goes 5% better, at {@link MOOD_LOW} or under 5% worse.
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
