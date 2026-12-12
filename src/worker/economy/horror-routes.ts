import { z } from "zod";
import { realToGame } from "../../shared/clock";
import { atLbsnaa } from "../../shared/economy/civil-services";
import { addMood } from "../../shared/economy/family";
import { notify } from "../../shared/economy/state";
import { attempt, FAIL_ENERGY, FAIL_MOOD } from "../../shared/horror/rules";
import { DEFAULT_STORY, storyById } from "../../shared/horror/stories";
import type { Change } from "./routes";

const AttemptBody = z.object({ choice: z.string().min(1).max(20), story: z.string().min(1).max(30).optional() });

/** A uniform [0,1) number from the platform's crypto source. */
export function cryptoRoll(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] as number) / 2 ** 32;
}

/**
 * "Raat ki Dilli". `POST /horror/attempt {choice, story?}` plays a story's current chapter at
 * night (game 23:00 to 04:00), once a game night per story (no story means the first one). The chance roll happens here, never on the
 * client; a fail resets the run and costs a little Energy and mood, and the one in a thousand
 * finish earns the story's title and stamp. All places are off-map night trips.
 */
export function horrorRoutes(change: Change, random: () => number = cryptoRoll) {
  change(
    "/horror/attempt",
    AttemptBody,
    ({ body, state, now, month, needs }) => {
      if (atLbsnaa(state.civil, now)) return { error: "away", status: 409 };
      const b = body as z.infer<typeof AttemptBody>;
      const story = storyById(b.story ?? DEFAULT_STORY);
      if (!story) return { error: "no_story", status: 409 };
      const r = attempt(state.horror[story.id], story, b.choice, now, random);
      if ("error" in r) return { error: r.error, status: 409 };
      const failed = r.outcome === "wrong" || r.outcome === "unlucky";
      let next = { ...state, horror: { ...state.horror, [story.id]: r.state } };
      if (r.outcome === "completed") {
        const t = realToGame(now);
        next = { ...next, moodEvents: { ...next.moodEvents, [story.stampEvent]: `${t.year}-${t.month}-${t.day}` } };
        next = notify(next, {
          month,
          kind: "home",
          text: `${story.name} poori! Tumhe "${story.title}" ka khitaab mila. ${story.stampName} stamp Passport mein.`,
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
