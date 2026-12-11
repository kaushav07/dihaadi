import { type MoodRecord, moodAt } from "../shared/economy/family";
import { moodBadge } from "../shared/economy/mood";

/**
 * The Player's mood as the HUD shows it. There is one mood, kept by the server in the economy
 * document; this module only remembers the last value the server sent (with when), and drifts it
 * towards rest with the same rule the server uses until the next answer comes.
 */
export type Mood = { label: string; emoji: string; value: number };

let last: MoodRecord | null = null;
const listeners = new Set<() => void>();

/** Records a mood value the server just sent. */
export function noteMood(value: number, at = Date.now()): void {
  last = { value, at };
  for (const l of listeners) l();
}

/** Calls `fn` whenever a new server mood arrives; returns the unsubscribe. */
export function onMood(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The mood worth a HUD badge now (Mast or Udaas), or null for an ordinary or unknown mood. */
export function moodNow(now = Date.now()): Mood | null {
  if (!last) return null;
  const value = moodAt(last, now);
  const badge = moodBadge(value);
  return badge ? { ...badge, value } : null;
}

/** Forgets the mood (signing out, tests). */
export function forgetMood(): void {
  last = null;
}
