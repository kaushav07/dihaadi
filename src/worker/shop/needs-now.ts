import { moodEnergyFactor } from "../../shared/economy/mood";
import { type Needs, needsAt } from "../../shared/needs";
import type { Db } from "../db";
import { economyStore } from "../economy/store";
import { shopStore } from "./store";

/** A Player's needs right now, Energy drained faster or slower by their mood. */
export async function needsNow(db: Db, playerId: string, now: number): Promise<Needs> {
  const [record, mood] = await Promise.all([shopStore(db).needs(playerId), economyStore(db).mood(playerId, now)]);
  return needsAt(record, now, moodEnergyFactor(mood));
}
