import { z } from "zod";
import { realToGame } from "../../shared/clock";
import { atLbsnaa } from "../../shared/economy/civil-services";
import { addMood } from "../../shared/economy/family";
import { notify } from "../../shared/economy/state";
import { attempt, FAIL_ENERGY, FAIL_MOOD, STAMP_EVENT, TITLE } from "../../shared/horror/rules";
import type { Change } from "./routes";

const AttemptBody = z.object({ choice: z.string().min(1).max(20) });

/** A uniform [0,1) number from the platform's crypto source. */
export function cryptoRoll(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] as number) / 2 ** 32;
}

/**
 * "Raat ki Dilli: Nauvi Chitthi". `POST /horror/attempt {choice}` plays the current chapter at
 * night (game 23:00 to 04:00), once a game night. The chance roll happens here, never on the
 * client; a fail resets the run and costs a little Energy and mood, and the one in a thousand
 * finish earns the title and the Raat ka Raja stamp. All places are off-map night trips.
 */
export function horrorRoutes(change: Change, random: () => number = cryptoRoll) {
  change(
    "/horror/attempt",
    AttemptBody,
    ({ body, state, now, month, needs }) => {
      if (atLbsnaa(state.civil, now)) return { error: "away", status: 409 };
      const r = attempt(state.horror, (body as z.infer<typeof AttemptBody>).choice, now, random);
      if ("error" in r) return { error: r.error, status: 409 };
      const failed = r.outcome === "wrong" || r.outcome === "unlucky";
      let next = { ...state, horror: r.state };
      if (r.outcome === "completed") {
        const t = realToGame(now);
        next = { ...next, moodEvents: { ...next.moodEvents, [STAMP_EVENT]: `${t.year}-${t.month}-${t.day}` } };
        next = notify(next, {
          month,
          kind: "home",
          text: `Nauvi chitthi poori! Tumhe "${TITLE}" ka khitaab mila. Raat ka Raja stamp Passport mein.`,
        });
      }
      if (failed) next = { ...next, mood: addMood(next.mood, FAIL_MOOD, now) };
      return {
        state: next,
        needs: failed ? { ...needs, energy: Math.max(0, needs.energy - FAIL_ENERGY) } : undefined,
        result: { horrorResult: { outcome: r.outcome, text: r.text } },
      };
    },
    { needs: true },
  );
}
