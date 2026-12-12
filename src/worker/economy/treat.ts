import { realToGame, weekdayOf } from "../../shared/clock";
import { enjoyTreat, type TreatPlace } from "../../shared/economy/mood";
import type { Db } from "../db";
import { economyStore } from "./store";

/**
 * The mood lift for a treat had at `where` (an ice cream at India Gate), saved to the economy
 * document: the lift, or 0 when it already lifted today. A lost race is tried once more; if that
 * loses too the treat was still bought and eaten, just without the lift.
 */
export async function treatMood(db: Db, playerId: string, where: TreatPlace, now: number): Promise<number> {
  const d = realToGame(now);
  const sunday = weekdayOf(d.year, d.month, d.day) === 0;
  const store = economyStore(db);
  for (let attempt = 0; attempt < 2; attempt++) {
    const { state, rev } = await store.load(playerId);
    const lift = enjoyTreat(state.mood, state.moodEvents, where, sunday, `${d.year}-${d.month}-${d.day}`, now);
    if (!lift) return 0;
    const saved = await store.commit(playerId, rev, { ...state, mood: lift.mood, moodEvents: lift.log }, []);
    if (saved !== null) return lift.delta;
  }
  return 0;
}
