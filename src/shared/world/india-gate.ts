import { doorFront, EMPTY, type GridTile, reachableFrom, type StreetNpc } from "./neighbourhood";
import { npcCharacter } from "./npc-lines";
import { type Rng, seededRng } from "./random";
import { NPC_SPRITES, T } from "./tiles";
import type { ZoneMap } from "./zone-map";

/**
 * A Sunday at India Gate: half of Delhi on the lawns. Mornings bring joggers, walkers and early
 * picnics; evenings bring families on durries, ice-cream carts every few steps, balloon sellers,
 * and a queue for the boats at the Boat Club pond. Pure and seeded: the same outing, the same crowd.
 */

/** The shop id of an India Gate ice-cream cart (a Thandi Sadak cart and its wala). */
export const ICE_CREAM_CART = "vendor:Ice-cream Wala";

export type Outing = "morning" | "evening";

/** World Clock hours of a Sunday outing: [from, to). */
export const OUTING_HOURS: Record<Outing, readonly [number, number]> = {
  morning: [6, 11],
  evening: [16, 22],
};

/** How many more of each turn up. */
export const SUNDAY_CROWD: Record<
  Outing,
  { families: number; carts: number; balloons: number; kids: number; joggers: number; boats: number }
> = {
  morning: { families: 4, carts: 1, balloons: 1, kids: 4, joggers: 8, boats: 2 },
  evening: { families: 12, carts: 3, balloons: 3, kids: 10, joggers: 1, boats: 4 },
};

/** Which Sunday outing it is at `hour` on `weekday` (0 = Sunday), or null on any other day or hour. */
export function indiaGateOuting(weekday: number, hour: number): Outing | null {
  if (weekday !== 0) return null;
  for (const outing of ["morning", "evening"] as const) {
    const [from, to] = OUTING_HOURS[outing];
    if (hour >= from && hour < to) return outing;
  }
  return null;
}

const FAMILY_SPRITES = [NPC_SPRITES.aunty, NPC_SPRITES.uncle, NPC_SPRITES.kid, NPC_SPRITES.officeWoman];
const LAWN = new Set<number>([T.lawn, T.grass]);

/** India Gate's lawns on a Sunday `outing`: everyone above added to the everyday map. Doors stay put. */
export function dressIndiaGate(map: ZoneMap, outing: Outing): ZoneMap {
  const rng = seededRng(`india-gate:sunday:${outing}`);
  const crowd = SUNDAY_CROWD[outing];
  const { width: W, height: H, spawn } = map;
  const at = (x: number, y: number) => y * W + x;
  const ground = [...map.ground];
  const deco = [...map.deco];
  const collide = [...map.collide];
  const npcs: StreetNpc[] = [...map.npcs];
  const signs = [...map.signs];
  const reach = reachableFrom(map, spawn);
  const fronts = new Set(map.doors.map((d) => at(doorFront(d).x, doorFront(d).y)));
  const people = new Set(npcs.map((n) => at(n.tile.x, n.tile.y)));

  const free = (x: number, y: number) => {
    if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return false;
    const k = at(x, y);
    return (
      reach.has(k) &&
      !collide[k] &&
      deco[k] === EMPTY &&
      !fronts.has(k) &&
      !people.has(k) &&
      Math.abs(x - spawn.x) + Math.abs(y - spawn.y) >= 3
    );
  };
  // A solid prop only where all eight tiles round it are open, so no way through ever closes.
  const loose = (x: number, y: number) => {
    if (!free(x, y)) return false;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (collide[at(x + dx, y + dy)] || fronts.has(at(x + dx, y + dy))) return false;
    return true;
  };
  const pickTile = (ok: (x: number, y: number) => boolean, minY = 2): GridTile | null => {
    for (let tries = 0; tries < 200; tries++) {
      const x = rng.int(1, W - 2);
      const y = rng.int(minY, H - 2);
      if (ok(x, y)) return { x, y };
    }
    return null;
  };
  const person = (t: GridTile, sprite: number, lineSetId: string, wander: boolean, extra: Partial<StreetNpc> = {}) => {
    npcs.push({ tile: t, sprite, lineSetId, wander, ...extra });
    people.add(at(t.x, t.y));
  };
  /** A prop with its seller standing beside it. */
  const stall = (tile: number, sprite: number, lineSetId: string, named: boolean) => {
    const t = pickTile((x, y) => loose(x, y) && (free(x + 1, y) || free(x - 1, y)), 14);
    if (!t) return;
    deco[at(t.x, t.y)] = tile;
    collide[at(t.x, t.y)] = true;
    const side = free(t.x + 1, t.y) ? 1 : -1;
    const who = named ? npcCharacter(lineSetId) : undefined;
    person({ x: t.x + side, y: t.y }, sprite, lineSetId, false, who ? { name: who.name, lines: who.lines } : {});
  };

  for (let n = 0; n < crowd.carts; n++) stall(T.thandiCart, NPC_SPRITES.hawker, "zone.ice-cream", true);
  for (let n = 0; n < crowd.balloons; n++) stall(T.balloons, NPC_SPRITES.hawker, "zone.balloon", false);

  // Families on durries: a two-tile mat on the grass, someone sitting on it.
  for (let n = 0; n < crowd.families; n++) {
    const t = pickTile(
      (x, y) =>
        free(x, y) &&
        free(x + 1, y) &&
        LAWN.has(ground[at(x, y)] as number) &&
        LAWN.has(ground[at(x + 1, y)] as number),
      14,
    );
    if (!t) continue;
    ground[at(t.x, t.y)] = T.picnicMat;
    ground[at(t.x + 1, t.y)] = T.picnicMat;
    person(t, rng.pick(FAMILY_SPRITES), "zone.family", false);
  }

  const wanderers = (count: number, lineSetId: string, sprite: (r: Rng) => number) => {
    for (let n = 0; n < count; n++) {
      const t = pickTile(free);
      if (t) person(t, sprite(rng), lineSetId, true);
    }
  };
  wanderers(crowd.kids, "zone.kid", () => NPC_SPRITES.kid);
  wanderers(crowd.joggers, "zone.jogger", () => NPC_SPRITES.jogger);

  // More paddle boats out on the Boat Club pond.
  const water: number[] = [];
  for (let k = 0; k < ground.length; k++) if (ground[k] === T.lakeWater && deco[k] === EMPTY) water.push(k);
  for (let n = 0; n < crowd.boats && water.length > 0; n++) {
    const k = water.splice(rng.int(0, water.length - 1), 1)[0] as number;
    deco[k] = T.boat;
  }
  const board = pickTile(loose, Math.floor(H / 2));
  if (board) {
    deco[at(board.x, board.y)] = T.signboard;
    collide[at(board.x, board.y)] = true;
    signs.push({
      tile: board,
      text:
        outing === "evening"
          ? "Boat Club lawns, Sunday shaam. Paddle boat ₹150 aadha ghanta, line mein lago. Lights 7 baje jalti hain."
          : "Boat Club lawns, Sunday subah. Pehle teen chakkar, phir chai. Boats 9 baje se.",
    });
  }

  return { ...map, ground, deco, collide, npcs, signs };
}
