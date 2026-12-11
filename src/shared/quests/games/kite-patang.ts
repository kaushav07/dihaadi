import { mulberry32, xmur3 } from "../../world/random";

/** Rivals to cut. */
export const KITE_RIVALS = 5;
/** How many times a rival may fly past before it escapes. */
export const KITE_PASSES = 3;

export type Rival = {
  /** Seconds for one pass from side to side. */
  speed: number;
  /** Where in the sky it flies (0 top to 1 bottom), for drawing. */
  height: number;
  /** Half the width of the cutting zone, as a share of the sky. */
  zone: number;
};

export type KiteState = {
  rivals: Rival[];
  /** The rival now in the sky, or -1 when all are done. */
  current: number;
  /** Seconds into the current rival's flight. */
  t: number;
  cut: number;
  slack: number;
  escaped: number;
};

export function startKite(seed: string): KiteState {
  const rng = mulberry32(xmur3(seed));
  const rivals: Rival[] = [];
  for (let i = 0; i < KITE_RIVALS; i++) {
    rivals.push({ speed: 2.2 - i * 0.2 + rng() * 0.2, height: 0.15 + rng() * 0.5, zone: 0.16 - i * 0.01 });
  }
  return { rivals, current: 0, t: 0, cut: 0, slack: 0, escaped: 0 };
}

/** Where the rival is across the sky: 0 (left) to 1 (right), sweeping back and forth. */
export function rivalX(r: Rival, t: number): number {
  return 0.5 - 0.5 * Math.cos((Math.PI * t) / r.speed);
}

/** Whether the rival's string is across the Player's string, which hangs from the middle. */
export function inCutZone(r: Rival, t: number): boolean {
  return Math.abs(rivalX(r, t) - 0.5) <= r.zone;
}

function nextRival(s: KiteState, cut: boolean): KiteState {
  const done = s.current + 1 >= s.rivals.length;
  return {
    ...s,
    current: done ? -1 : s.current + 1,
    t: 0,
    cut: s.cut + (cut ? 1 : 0),
    escaped: s.escaped + (cut ? 0 : 1),
  };
}

/** Time passes: after `KITE_PASSES` crossings the rival gets away. */
export function tickKite(s: KiteState, dt: number): KiteState {
  if (s.current < 0) return s;
  const rival = s.rivals[s.current] as Rival;
  const t = s.t + dt;
  if (t >= rival.speed * KITE_PASSES) return nextRival(s, false);
  return { ...s, t };
}

/** The Player pulls the string. Right on the crossing it cuts the rival; otherwise the string goes slack. */
export function pullKite(s: KiteState): KiteState {
  if (s.current < 0) return s;
  const rival = s.rivals[s.current] as Rival;
  if (inCutZone(rival, s.t)) return nextRival(s, true);
  return { ...s, slack: s.slack + 1 };
}

export const kiteDone = (s: KiteState) => s.current < 0;

/** Score 0 to 100: each cut kite is worth 20, each slack pull costs 3. */
export function kiteScore(s: Pick<KiteState, "cut" | "slack">): number {
  return Math.max(0, Math.min(100, Math.round((100 * s.cut) / KITE_RIVALS - 3 * s.slack)));
}
