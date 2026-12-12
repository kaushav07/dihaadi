import { z } from "zod";
import { realToGame } from "../../shared/clock";
import { addMood } from "../../shared/economy/family";
import { answerConflict, CHORES, doChore, gameWeek, waterRunMoves } from "../../shared/economy/flatmates";
import { type Move, notify } from "../../shared/economy/state";
import type { Change } from "./routes";

const ChoreBody = z.object({ chore: z.enum(CHORES as unknown as [string, ...string[]]) });
const AnswerBody = z.object({ choice: z.string().min(1).max(20) });

/** The game day key the flat's moments go by. */
export const flatDay = (now: number) => {
  const t = realToGame(now);
  return `${t.year}-${t.month}-${t.day}`;
};

/**
 * Flatmates: doing a chore on this week's rota (the water run is paid by you and paid back on
 * UPI), and answering the day's moment in the flat. The household itself comes and goes with
 * the lease, in the sync.
 */
export function flatRoutes(change: Change) {
  change("/flat/chore", ChoreBody, ({ body, state, now, month }) => {
    const { chore } = body as { chore: (typeof CHORES)[number] };
    if (!state.flat) return { error: "no_flatmates", status: 409 };
    const done = doChore(state.flat, chore, gameWeek(realToGame(now)));
    if (!done) return { error: "not_your_chore", status: 409 };
    const moves: Move[] = chore === "water" ? waterRunMoves(state.flat) : [];
    const who = state.flat.mates.map((m) => m.name).join(" aur ");
    return {
      state: notify(
        { ...state, flat: done.flat, mood: addMood(state.mood, done.mood, now) },
        { month, kind: "home", text: `Rota done: ${who} ne group pe 🙏 bheja.` },
      ),
      moves,
      result: { chore: { chore, mood: done.mood } },
    };
  });

  change("/flat/answer", AnswerBody, ({ body, state, now, month, playerId }) => {
    const { choice } = body as z.infer<typeof AnswerBody>;
    if (!state.flat) return { error: "no_flatmates", status: 409 };
    const r = answerConflict(state.flat, playerId, flatDay(now), choice);
    if (!r) return { error: "nothing_to_answer", status: 409 };
    const moves: Move[] = r.cost > 0 ? [{ amount: -r.cost, note: `Flat ka kharcha (${r.mate.name})` }] : [];
    return {
      state: notify(
        { ...state, flat: r.flat, mood: r.mood !== 0 ? addMood(state.mood, r.mood, now) : state.mood },
        { month, kind: "home", text: r.reply },
      ),
      moves,
      result: { answered: { reply: r.reply, mood: r.mood } },
    };
  });
}
