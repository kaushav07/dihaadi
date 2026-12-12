import { realToGame } from "../clock";
import { addGameDays } from "../jobs/game-time";
import { DEFAULT_STORY, STORIES, type Story, type StoryId, storyById } from "./stories";

/** A full run of any story completes at exactly 0.1%. */
export const FULL_RUN_ODDS = 0.001;
/** Per-chapter pass chance with every right choice: a story's chapters multiply to 0.1%. */
export const pChapter = (story: Story): number => FULL_RUN_ODDS ** (1 / story.chapters.length);
/** A failed night costs a little. */
export const FAIL_ENERGY = 15;
export const FAIL_MOOD = -4;

export type HorrorState = {
  /** Chapters passed in the current run. */
  chapter: number;
  /** The game night (`y-m-d`, the evening's date) of the last attempt. */
  lastNight: string | null;
  runs: number;
  fails: number;
  completions: number;
};

export const newHorror = (): HorrorState => ({ chapter: 0, lastNight: null, runs: 0, fails: 0, completions: 0 });

/** Every story keeps its own run and its own once-a-night limit. */
export type HorrorStates = Record<StoryId, HorrorState>;

export const newHorrorStates = (): HorrorStates => ({ nauvi: newHorror(), "aakhri-show": newHorror() });

/**
 * Old docs kept one run state under `horror`; that was the first story. Anything else is read
 * story by story over the defaults.
 */
export function normalizeHorror(raw: unknown): HorrorStates {
  const out = newHorrorStates();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.chapter === "number")
    return { ...out, [DEFAULT_STORY]: { ...out[DEFAULT_STORY], ...(r as Partial<HorrorState>) } };
  for (const s of STORIES) {
    const v = r[s.id];
    if (v && typeof v === "object") out[s.id] = { ...out[s.id], ...(v as Partial<HorrorState>) };
  }
  return out;
}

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
export function attempt(
  state: HorrorState,
  story: Story,
  choiceId: string,
  now: number,
  roll: () => number,
): AttemptResult {
  if (!isNight(now)) return { error: "daytime" };
  const night = nightKey(now);
  if (state.lastNight === night) return { error: "tonight_done" };
  const ch = story.chapters[state.chapter];
  if (!ch?.choices.some((c) => c.id === choiceId)) return { error: "no_choice" };
  const runs = state.chapter === 0 ? state.runs + 1 : state.runs;
  const base = { ...state, lastNight: night, runs };
  if (choiceId !== ch.correct) return fail(base, "wrong", "Galat faisla. Raat ne tumhe wapas bhej diya.");
  if (roll() >= pChapter(story))
    return fail(base, "unlucky", "Sab sahi kiya, par aaj raat kahani ne darwaza nahi kholi.");
  if (state.chapter + 1 >= story.chapters.length) {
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

/** One story as the Player sees it: no answer, and the run so far. */
function storyView(story: Story, state: HorrorState, now: number) {
  const ch = story.chapters[state.chapter];
  const night = isNight(now);
  return {
    id: story.id,
    name: story.name,
    night,
    done: state.lastNight === nightKey(now),
    chapter: state.chapter,
    total: story.chapters.length,
    runs: state.runs,
    fails: state.fails,
    completions: state.completions,
    title: state.completions > 0 ? story.title : null,
    stampName: story.stampName,
    current: night && ch ? { place: ch.place, title: ch.title, story: ch.story, choices: ch.choices } : null,
    locked: night ? null : "Yeh kahani sirf raat ko khulti hai",
  };
}

export function horrorView(states: HorrorStates, now: number) {
  return { stories: STORIES.map((s) => storyView(s, states[s.id], now)) };
}

export { storyById };
