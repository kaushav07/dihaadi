import { seededRng } from "../world/random";

/**
 * Gully cricket in the society park or the lane: two overs against the neighbourhood kids and
 * the uncles fielding in chappals. A timing game: swing as the ball reaches the bat. Gully rules
 * apply: "upar gaya toh out" (a ball over the roofs is out, and someone has to fetch it) and
 * "one tip one hand" (a catch off one bounce, one-handed, is out too). Pure and seeded, so the
 * same seed bowls the same twelve balls.
 */

/** Balls in an innings: two overs. */
export const GULLY_BALLS = 12;
/** Wickets before the innings ends ("last man batting" is not allowed here). */
export const GULLY_WICKETS = 2;
/** Runs that score 100: a very good evening. */
export const GULLY_TARGET = 30;
/** Seconds the bowler takes to run in before each ball. */
export const RUN_UP = 0.8;
/** Where in the ball's flight the bat should meet it (0 release, 1 at the stumps). */
export const SWEET_SPOT = 0.88;
/** Past this point of its flight the ball has gone by: bowled if straight, else left alone. */
export const TOO_LATE = 1.15;

export type Ball = {
  /** Seconds from release to the stumps. */
  speed: number;
  /** Straight at the stumps: a miss is bowled. */
  straight: boolean;
  /** Who bowls it. */
  bowler: string;
};

export type Outcome =
  | { kind: "runs"; runs: 0 | 1 | 2 | 4 | 6; line: string }
  | { kind: "out"; how: "bowled" | "upar-gaya" | "one-tip-one-hand"; line: string };

export type GullyState = {
  seed: string;
  balls: Ball[];
  /** The ball now being bowled, or GULLY_BALLS once done. */
  i: number;
  /** Seconds into this ball, run-up included. */
  t: number;
  runs: number;
  wickets: number;
  log: Outcome[];
};

const BOWLERS = ["Chhotu", "Pinky", "Sharma Uncle", "Bunty", "Golu", "Verma Aunty ka beta"];

export function startGully(seed: string): GullyState {
  const rng = seededRng(`gully|${seed}`);
  const balls: Ball[] = [];
  for (let n = 0; n < GULLY_BALLS; n++) {
    // The second over is quicker: the uncles have warmed up.
    const base = n < 6 ? 1.5 : 1.25;
    balls.push({ speed: base - rng.next() * 0.35, straight: rng.chance(0.6), bowler: rng.pick(BOWLERS) });
  }
  return { seed, balls, i: 0, t: 0, runs: 0, wickets: 0, log: [] };
}

export const gullyDone = (s: GullyState) => s.i >= s.balls.length || s.wickets >= GULLY_WICKETS;

/** How far through its flight the current ball is: below 0 during the run-up. */
export function ballProgress(s: GullyState): number {
  const ball = s.balls[s.i];
  if (!ball) return 0;
  return (s.t - RUN_UP) / ball.speed;
}

function resolve(s: GullyState, outcome: Outcome): GullyState {
  return {
    ...s,
    i: s.i + 1,
    t: 0,
    runs: s.runs + (outcome.kind === "runs" ? outcome.runs : 0),
    wickets: s.wickets + (outcome.kind === "out" ? 1 : 0),
    log: [...s.log, outcome],
  };
}

/** Time passes; a ball that goes by unplayed is bowled (if straight) or a dot. */
export function tickGully(s: GullyState, dt: number): GullyState {
  if (gullyDone(s)) return s;
  const next = { ...s, t: s.t + dt };
  if (ballProgress(next) < TOO_LATE) return next;
  const ball = s.balls[s.i] as Ball;
  return resolve(
    next,
    ball.straight
      ? { kind: "out", how: "bowled", line: "Bowled! Stumps = eent. Eent gir gayi." }
      : { kind: "runs", runs: 0, line: "Chhod diya. Wide maangne ka koi fayda nahi, umpire bhi bowler hai." },
  );
}

/**
 * The Player swings. How close to the sweet spot decides it: a six (unless it goes over the
 * roofs: upar gaya toh out), a four, a single or two, an edge (one tip one hand, maybe), or a miss.
 * A swing during the run-up does nothing.
 */
export function swingGully(s: GullyState): GullyState {
  if (gullyDone(s)) return s;
  const p = ballProgress(s);
  if (p < 0) return s;
  const ball = s.balls[s.i] as Ball;
  const err = Math.abs(p - SWEET_SPOT);
  const rng = seededRng(`gully-shot|${s.seed}|${s.i}`);
  if (err <= 0.05) {
    if (rng.chance(0.3))
      return resolve(s, {
        kind: "out",
        how: "upar-gaya",
        line: "Upar gaya! Sharma ji ki chhat pe. Rule hai: upar gaya toh out. Aur ball laana bhi tumhe hai.",
      });
    return resolve(s, { kind: "runs", runs: 6, line: "Chakka! Seedha nali ke paar." });
  }
  if (err <= 0.1) return resolve(s, { kind: "runs", runs: 4, line: "Chauka! Scooter ke neeche se boundary." });
  if (err <= 0.16) {
    const runs = rng.chance(0.5) ? 2 : 1;
    return resolve(s, { kind: "runs", runs, line: runs === 2 ? "Do run! Uncle chappal mein daude." : "Ek run." });
  }
  if (err <= 0.24) {
    if (rng.chance(0.4))
      return resolve(s, {
        kind: "out",
        how: "one-tip-one-hand",
        line: "Edge, ek tappa, Pinky ne ek haath se pakda. One tip one hand: OUT!",
      });
    return resolve(s, { kind: "runs", runs: 1, line: "Edge laga, ek run chura liya." });
  }
  if (ball.straight) return resolve(s, { kind: "out", how: "bowled", line: "Hawa mein bat ghumaya. Bowled!" });
  return resolve(s, { kind: "runs", runs: 0, line: "Hawa mein bat. Dot ball." });
}

/** Score 0 to 100 from the runs made. */
export function gullyScore(s: Pick<GullyState, "runs">): number {
  return Math.max(0, Math.min(100, Math.round((100 * s.runs) / GULLY_TARGET)));
}

/**
 * When the kids are out playing: weekday evenings (4 pm to 7 pm, after tuition and before it
 * gets dark), and all day on Saturday and Sunday (7 am to 7 pm).
 */
export function gullyOpen(t: { hour: number; weekday: number }): boolean {
  const weekend = t.weekday === 0 || t.weekday === 6;
  return weekend ? t.hour >= 7 && t.hour < 19 : t.hour >= 16 && t.hour < 19;
}

/** The mood lift of an innings: playing is fun either way, playing well a little more. */
export function gullyLift(score: number): number {
  return score >= 60 ? 6 : 3;
}

/** How likely an innings ends with a broken window: rare, and always comic. */
export const WINDOW_CHANCE = 0.08;
/** The Player's share for the glass (everyone chips in). */
export const WINDOW_SHARE = 200;

/** Whether today's innings broke a window, seeded by who played and the game day. */
export function brokeWindow(playerId: string, dayKey: string): boolean {
  return seededRng(`gully-window|${playerId}|${dayKey}`).chance(WINDOW_CHANCE);
}
