import { doorFront, type GridTile, type StreetNpc, type WalkMap } from "./neighbourhood";

/**
 * Delhi crowd rules, pure so they can be tested: people (and animals) never stand where the
 * Player needs to pass, and when the Player walks into someone they step aside, swap places
 * or let the Player squeeze by. Nobody ever blocks a way for good.
 */

export type Step = { x: number; y: number };

/**
 * What happens when the Player walks into someone:
 * - `sidestep`: they step to `to` (out of the way) and the Player walks on;
 * - `swap`: they step onto the Player's tile while the Player takes theirs;
 * - `squeeze`: they stay put (seated, a sitting cow) and the Player squeezes past them;
 * - `wait`: they are mid-step; try again in a moment.
 */
export type Bump = { kind: "sidestep"; to: GridTile } | { kind: "swap" } | { kind: "squeeze" } | { kind: "wait" };

export type Bumped = {
  tile: GridTile;
  /** Mid-step, or busy talking. */
  busy: boolean;
  /** Sits on a chair or on the ground: will not get up for a stranger. */
  seated?: boolean;
  /** Animals do not swap places with people; they shuffle aside or let you by. */
  animal?: boolean;
};

const add = (t: GridTile, d: Step): GridTile => ({ x: t.x + d.x, y: t.y + d.y });

/**
 * How someone in the way reacts to the Player stepping by `dir` from `player`. `canStand`
 * says whether they may stand on a tile (open, nobody there, not a doorway).
 * Prefers stepping aside (left or right of the Player's way, then further ahead), else swapping;
 * people who are sitting, and animals with nowhere to go, let the Player squeeze past.
 */
export function resolveBump(
  player: GridTile,
  dir: Step,
  who: Bumped,
  canStand: (t: GridTile) => boolean,
  /** Which side to try first; pass a coin flip for variety. */
  leftFirst = true,
): Bump {
  if (who.busy) return { kind: "wait" };
  if (who.seated) return { kind: "squeeze" };
  const left = { x: dir.y, y: -dir.x };
  const right = { x: -dir.y, y: dir.x };
  const sides = leftFirst ? [left, right] : [right, left];
  for (const d of [...sides, dir]) {
    const to = add(who.tile, d);
    if (to.x === player.x && to.y === player.y) continue;
    if (canStand(to)) return { kind: "sidestep", to };
  }
  return who.animal ? { kind: "squeeze" } : { kind: "swap" };
}

/** Tiles nobody may idle on: every door (and gate) and the tile in front of it. */
export function keepOutTiles(map: Pick<WalkMap, "width" | "doors">): Set<number> {
  const out = new Set<number>();
  for (const d of map.doors) {
    out.add(d.tile.y * map.width + d.tile.x);
    const f = doorFront(d);
    out.add(f.y * map.width + f.x);
  }
  return out;
}

const STEPS: Step[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

/**
 * Moves anyone generated onto a doorway (a door, a gate or the tile in front of one) to the
 * nearest open tile that is not a doorway and nobody else's, searching on foot from where they
 * stood. Everyone else keeps their place; nobody is dropped, so indices into `npcs` stay valid.
 */
export function clearDoorways<M extends Pick<WalkMap, "width" | "height" | "collide" | "doors" | "npcs" | "spawn">>(
  map: M,
): StreetNpc[] {
  const W = map.width;
  const keepOut = keepOutTiles(map);
  const k = (t: GridTile) => t.y * W + t.x;
  const taken = new Set(map.npcs.map((n) => k(n.tile)));
  taken.add(k(map.spawn));
  const open = (t: GridTile) =>
    t.x > 0 && t.y > 0 && t.x < W - 1 && t.y < map.height - 1 && map.collide[k(t)] === false;
  return map.npcs.map((npc) => {
    if (!keepOut.has(k(npc.tile))) return npc;
    const seen = new Set([k(npc.tile)]);
    const queue = [npc.tile];
    for (let head = 0; head < queue.length && head < 400; head++) {
      const cur = queue[head] as GridTile;
      for (const s of STEPS) {
        const t = add(cur, s);
        if (seen.has(k(t)) || !open(t)) continue;
        seen.add(k(t));
        if (!keepOut.has(k(t)) && !taken.has(k(t))) {
          taken.delete(k(npc.tile));
          taken.add(k(t));
          return { ...npc, tile: t };
        }
        queue.push(t);
      }
    }
    return npc;
  });
}

/**
 * The step that takes someone from `from` toward `to`, trying the longer axis first, or null
 * when every useful step is shut. Used by people who were pushed aside to go back to their spot.
 */
export function stepToward(from: GridTile, to: GridTile, canStand: (t: GridTile) => boolean): Step | null {
  const dx = Math.sign(to.x - from.x);
  const dy = Math.sign(to.y - from.y);
  const tries: Step[] =
    Math.abs(to.x - from.x) >= Math.abs(to.y - from.y)
      ? [
          { x: dx, y: 0 },
          { x: 0, y: dy },
        ]
      : [
          { x: 0, y: dy },
          { x: dx, y: 0 },
        ];
  for (const s of tries) if ((s.x !== 0 || s.y !== 0) && canStand(add(from, s))) return s;
  return null;
}

/** A step off a doorway onto any open neighbour, or null if there is none. */
export function stepOff(from: GridTile, canStand: (t: GridTile) => boolean): Step | null {
  for (const s of STEPS) if (canStand(add(from, s))) return s;
  return null;
}

/** Short things people say when the Player pushes past, Delhi style. */
export const BUMP_LINES = [
  "Arre bhai, side do!",
  "Dekh ke chalo, boss.",
  "Haan haan, nikal jao.",
  "Aaram se, bhaiya!",
  "Excuse me ji.",
  "Line mein aao... achha jao.",
  "Oye, dhakka mat do!",
] as const;

/** What a local says when pushed past, in their own voice; anyone else uses {@link BUMP_LINES}. */
const LOCAL_BUMP_LINES: Readonly<Record<string, readonly string[]>> = {
  "local.rickshaw-wallah": ["Ghanti suni nahi? Tring tring!", "Aaram se, sawari baithi hai."],
  "local.porter": ["Bachke! Bojh hai sar pe!", "Side, side, bhaiya, mirchi aa rahi hai!"],
  "local.aspirant": ["Sorry, notes padh raha tha.", "Arre, mera Laxmikanth gira diya!"],
  "local.coaching-tout": ["Pamphlet toh le jao!", "Demo class free hai, dhakka bhi free!"],
  "local.gym-bro": ["Oye, shaker sambhal ke, paaji!", "Koi na bro, chest day tha."],
  "local.punjabi-aunty": ["Hai rabba, dhyaan se puttar!", "Koi gal nahi, kha pi ke chala kar."],
  "local.techie": ["Sorry, Slack dekh raha tha.", "My bad, call pe hoon."],
  "local.du-student": ["Sorry yaar, class ke liye late hoon.", "Oops! Chalo, canteen mein milte hain."],
  "local.chai-break": ["Chai mat girao, boss!", "Arre, kulhad bach gaya. Theek hai."],
};

/** The lines someone with line set `lineSetId` may say when pushed past. */
export function bumpLinesFor(lineSetId: string): readonly string[] {
  return LOCAL_BUMP_LINES[lineSetId] ?? BUMP_LINES;
}
