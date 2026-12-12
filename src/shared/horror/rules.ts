import { realToGame } from "../clock";
import { addGameDays } from "../jobs/game-time";
import { CHAPTER_COUNT, CHAPTERS } from "./chapters";

/** Per-chapter pass chance with every right choice: nine of them multiply to exactly 0.1%. */
export const FULL_RUN_ODDS = 0.001;
export const P_CHAPTER = FULL_RUN_ODDS ** (1 / CHAPTER_COUNT);
export const TITLE = "Nauvi Chitthi";
export const STAMP_EVENT = "raat-ka-raja";
/** A failed night costs a little. */
export const FAIL_ENERGY = 15;
export const FAIL_MOOD = -4;

export type HorrorState = {
  /** Chapters passed in the current run (0 to 8). */
  chapter: number;
  /** The game night (`y-m-d`, the evening's date) of the last attempt. */
  lastNight: string | null;
  runs: number;
  fails: number;
  completions: number;
};

export const newHorror = (): HorrorState => ({ chapter: 0, lastNight: null, runs: 0, fails: 0, completions: 0 });

/** Stories open between 23:00 and 04:00 game time. */
export function isNight(now: number): boolean {
  const h = realToGame(now).hour;
  return h >= 23 || h < 4;
}

/** The night an instant belongs to: after midnight is still the evening's night. */
export function nightKey(now: number): string {
  const t = realToGame(now);
  const at = t.hour < 4 ? addGameDays(now, -1) : now;
  const d = realToGame(at);
  return `${d.year}-${d.month}-${d.day}`;
}

export type Outcome = "passed" | "completed" | "wrong" | "unlucky";

export type AttemptResult =
  | { error: "daytime" | "tonight_done" | "no_choice" }
  | { state: HorrorState; outcome: Outcome; text: string };

/**
 * One chapter attempt. `roll` is a uniform [0,1) number from the Worker's crypto source and is
 * only drawn after a right choice; a wrong choice always fails.
 */
export function attempt(state: HorrorState, choiceId: string, now: number, roll: () => number): AttemptResult {
  if (!isNight(now)) return { error: "daytime" };
  const night = nightKey(now);
  if (state.lastNight === night) return { error: "tonight_done" };
  const ch = CHAPTERS[state.chapter];
  if (!ch?.choices.some((c) => c.id === choiceId)) return { error: "no_choice" };
  const runs = state.chapter === 0 ? state.runs + 1 : state.runs;
  const base = { ...state, lastNight: night, runs };
  if (choiceId !== ch.correct) return fail(base, "wrong", "Galat faisla. Raat ne tumhe wapas bhej diya.");
  if (roll() >= P_CHAPTER) return fail(base, "unlucky", "Sab sahi kiya, par aaj raat kahani ne darwaza nahi kholi.");
  if (state.chapter + 1 >= CHAPTER_COUNT) {
    return {
      state: { ...base, chapter: 0, completions: state.completions + 1 },
      outcome: "completed",
      text: ch.passed,
    };
  }
  return { state: { ...base, chapter: state.chapter + 1 }, outcome: "passed", text: ch.passed };
}

const WAKE_UPS = [
  "Subah Rajiv Chowk ki bench pe aankh khuli, haath mein ek chai ka cup.",
  "Subah Lodhi Garden ki bench pe uthe, paas mein ek biscuit ka packet.",
  "Subah India Gate ke paas ek chai wale ne jagaya: 'Bhaiya, chai?'",
  "Subah Sarojini ke footpath pe neend khuli, jeb mein ek diya ki baati.",
];

function fail(base: HorrorState, outcome: "wrong" | "unlucky", why: string): AttemptResult {
  const wake = WAKE_UPS[base.fails % WAKE_UPS.length];
  return { state: { ...base, chapter: 0, fails: base.fails + 1 }, outcome, text: `${why} ${wake}` };
}

/** The story the Player sees: no answer, and the run so far. */
export function horrorView(state: HorrorState, now: number) {
  const ch = CHAPTERS[state.chapter];
  const night = isNight(now);
  return {
    night,
    done: state.lastNight === nightKey(now),
    chapter: state.chapter,
    total: CHAPTER_COUNT,
    runs: state.runs,
    fails: state.fails,
    completions: state.completions,
    title: state.completions > 0 ? TITLE : null,
    current: night && ch ? { place: ch.place, title: ch.title, story: ch.story, choices: ch.choices } : null,
    locked: night ? null : "Yeh kahani sirf raat ko khulti hai",
  };
}
