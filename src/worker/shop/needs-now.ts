import { moodEnergyFactor } from "../../shared/economy/mood";
import { NEEDS_START, type Needs, needsAt, resumeAfterOffline } from "../../shared/needs";
import type { Db } from "../db";
import { economyStore } from "../economy/store";
import { shopStore } from "./store";

/** "Seen playing" is written at most this often (real ms), to keep D1 writes down. */
export const SEEN_EVERY_MS = 60_000;

/**
 * A Player's needs right now, Energy drained faster or slower by their mood. Needs pause while
 * the Player is away (`resumeAfterOffline`): every read notes they were seen, and the first read
 * after time away restamps the needs so the gap is skipped.
 */
export async function needsNow(db: Db, playerId: string, now: number): Promise<Needs> {
  const store = shopStore(db);
  const [stored, mood] = await Promise.all([store.needsSeen(playerId), economyStore(db).mood(playerId, now)]);
  if (!stored) return { ...NEEDS_START };
  const factor = moodEnergyFactor(mood);
  const record = resumeAfterOffline(stored.record, stored.seenAt, now, factor);
  const lastSeen = Math.max(stored.record.at, stored.seenAt ?? 0);
  if (record !== stored.record || now - lastSeen >= SEEN_EVERY_MS) {
    await store.seen(playerId, now, record, stored.record.at);
  }
  return needsAt(record, now, factor);
}
