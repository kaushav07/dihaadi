import type { LandmarkCategory, Mall } from "../schema/world";
import { type WalkExit, type WalkSide, walkExits } from "../walks";
import { addAnimals, animalsFor } from "./animals";
import { generateMarket } from "./bazaar";
import {
  type DoorFacing,
  doorFront,
  EMPTY,
  generateNeighbourhood,
  NEIGHBOURHOOD_HEIGHT as NEIGHBOURHOOD_ROWS,
  type Neighbourhood,
  type NeighbourhoodOptions,
  reachableFrom,
  type StreetPlace,
} from "./neighbourhood";
import { T } from "./tiles";
import type { ZoneLabel, ZoneMap } from "./zone-map";
import { stripMarketFor, type Zone, zonesAt } from "./zones";

/**
 * A place's whole street: its neighbourhood, its own market (if it has one) along the bottom,
 * and gates in the bottom wall to the Zones nearby (markets and landmarks), which open in
 * their own scene. Same place and options, same street.
 */
export type Street = Neighbourhood & {
  /** Names painted over the street: the market's banner and its famous shops. */
  labels: ZoneLabel[];
};

/** A line under each kind of Zone on its gate. */
const BLURBS: Partial<Record<LandmarkCategory, string>> & { market: string; default: string } = {
  market: "Market. Bargain shuru karo, 'aakhri rate' pe khatam.",
  default: "Dekhne layak. Seriously.",
  fort: "Fort. Deewarein 500 saal purani, selfie stick naye.",
  monument: "Monument. Ticket lo, itihaas free.",
  tomb: "Tomb and gardens. Shaanti, kabootar, aur couples.",
  lake: "Lake. Boating, battakh aur shaam ki hawa.",
  park: "Park. Morning walkers ki raajdhani.",
  garden: "Garden. Phool mat todna. Photo le lo.",
  forest: "Jungle trail. Trail se mat hatna, bandar se mat ladna.",
  ridge: "Ridge forest. Ped, pathar, bandar, aur shaanti.",
  wildlife: "Wildlife sanctuary. Neelgai dikhe toh hello bolna.",
  temple: "Temple. Joote bahar, mann andar.",
  gurudwara: "Gurudwara. Sir dhako, langar chhako.",
  mosque: "Masjid. Shaanti se, salaam ke saath.",
  dargah: "Dargah. Qawwali Thursday ko.",
  church: "Church. Shaant raho, candle jalao.",
  ghat: "Ghat. Yamuna kinare seedhiyan.",
  bridge: "Viewpoint. Selfie lo, gaadi mat roko.",
};

/** A mall's line on its gate, by how alive it is. */
const MALL_BLURBS: Record<Mall["status"], string> = {
  open: "Mall. AC, escalator, aur 'Upto 70% off'.",
  dying: "Mall. Aadhi dukaanein khuli, aadhi 'To Let'.",
  dead: "Mall (kehne ko). Guard akela hai, milne chale jao.",
};

function blurb(z: Zone): string {
  if (z.kind === "market") return BLURBS.market;
  if (z.kind === "mall") return MALL_BLURBS[z.mall.status];
  return BLURBS[z.landmark.category] ?? BLURBS.default;
}

/** Puts `bottom` (a market with an open top) under `top`, in place of top's bottom wall. */
export function stackBelow(top: Street, bottom: ZoneMap): Street {
  const off = top.height - 1;
  const cut = off * top.width;
  const shift = <T extends { tile: { x: number; y: number } }>(o: T): T => ({
    ...o,
    tile: { x: o.tile.x, y: o.tile.y + off },
  });
  return {
    ...top,
    height: off + bottom.height,
    ground: [...top.ground.slice(0, cut), ...bottom.ground],
    build: [...top.build.slice(0, cut), ...bottom.build],
    deco: [...top.deco.slice(0, cut), ...bottom.deco],
    collide: [...top.collide.slice(0, cut), ...bottom.collide],
    buildings: [...top.buildings, ...bottom.buildings.map((b) => ({ ...b, y: b.y + off }))],
    doors: [...top.doors, ...bottom.doors.map(shift)],
    npcs: [...top.npcs, ...bottom.npcs.map(shift)],
    signs: [...top.signs, ...bottom.signs.map(shift)],
    labels: [...top.labels, ...bottom.labels.map((l) => ({ ...l, y: l.y + off }))],
  };
}

/**
 * Gates in the bottom wall, spread along it, one per Zone; the Player walks down through one.
 * The wall either side of each gate reads as a signpost: the Zone, and every Zone from here.
 */
export function addGates(street: Street, zones: Zone[]): Street {
  if (zones.length === 0) return street;
  const { width: W, height: H } = street;
  const at = (x: number, y: number) => y * W + x;
  const fronts = new Set(street.doors.map((d) => at(doorFront(d).x, doorFront(d).y)));
  const people = new Set(street.npcs.map((n) => at(n.tile.x, n.tile.y)));
  const deco = [...street.deco];
  const doors = [...street.doors];
  const signs = [...street.signs];
  const used: number[] = [];
  const ok = (x: number) =>
    x >= 2 &&
    x <= W - 3 &&
    used.every((u) => Math.abs(u - x) >= 3) &&
    !street.collide[at(x, H - 2)] &&
    street.deco[at(x, H - 2)] === EMPTY &&
    !fronts.has(at(x, H - 2)) &&
    !people.has(at(x, H - 2));
  const list = zones.map((z) => z.name).join(" · ");
  zones.forEach((zone, n) => {
    const target = Math.round(((n + 1) * (W - 1)) / (zones.length + 1));
    for (let d = 0; d < W; d++) {
      const x = [target + d, target - d].find(ok);
      if (x === undefined) continue;
      used.push(x);
      deco[at(x, H - 1)] = T.zoneGate;
      doors.push({ tile: { x, y: H - 1 }, target: "zone", label: zone.name, facing: "up", zone: zone.id });
      signs.push({ tile: { x: x - 1, y: H - 1 }, text: `${zone.name}. ${blurb(zone)}` });
      signs.push({ tile: { x: x + 1, y: H - 1 }, text: `Signpost: ${list}.` });
      return;
    }
  });
  return { ...street, deco, doors, signs };
}

/** The street for a place, with its market strip, its gates to nearby Zones and its exits next door. */
export function generateStreet(place: StreetPlace, opts: NeighbourhoodOptions = {}): Street {
  let street: Street = { ...generateNeighbourhood(place, opts), labels: [] };
  const strip = stripMarketFor(place.id);
  if (strip) street = pointTo(stackBelow(street, generateMarket(strip, { openTop: true })), strip.name);
  street = addGates(street, zonesAt(place));
  street = addWalkExits(street, walkExits(`${place.kind}:${place.id}`));
  return addAnimals(street, animalsFor(place), `${place.kind}:${place.id}`);
}

/** The arrow on a signpost for each edge. */
export const WALK_ARROWS: Record<WalkSide, string> = { north: "↑", south: "↓", east: "→", west: "←" };

/** Which way each edge's exit faces: into the street. */
const EXIT_FACING: Record<WalkSide, DoorFacing | undefined> = {
  north: undefined,
  south: "up",
  east: "left",
  west: "right",
};

const SIDES: readonly WalkSide[] = ["north", "south", "east", "west"];
/** Where an exit goes when its own edge is walled off: its own wall, the two beside it, then across. */
const FALLBACK: Record<WalkSide, readonly WalkSide[]> = {
  north: ["north", "east", "west", "south"],
  south: ["south", "east", "west", "north"],
  east: ["east", "north", "south", "west"],
  west: ["west", "north", "south", "east"],
};

/** How far apart exits and gates on one wall stay, so their signposts never touch. */
const EXIT_SPACING = 3;

/**
 * Exits in the boundary wall to the places next door (shared/walks.ts), each on the edge that
 * faces its place: a gap in the wall (a door with target "walk") with a green signpost on the
 * wall either side. West and east exits sit in the neighbourhood's own rows, never the market
 * strip below; a south exit shares the bottom wall with the Zone gates, clear of them. Each
 * exit's front is a free tile the Player can reach from the spawn.
 */
export function addWalkExits(street: Street, exits: readonly WalkExit[]): Street {
  if (exits.length === 0) return street;
  const { width: W, height: H } = street;
  const at = (x: number, y: number) => y * W + x;
  const reach = reachableFrom(street, street.spawn);
  const fronts = new Set(street.doors.map((d) => at(doorFront(d).x, doorFront(d).y)));
  const people = new Set(street.npcs.map((n) => at(n.tile.x, n.tile.y)));
  const deco = [...street.deco];
  const doors = [...street.doors];
  const signs = [...street.signs];
  // Tiles along each wall already holding a gate or exit, as the position along that wall.
  const used: Record<WalkSide, number[]> = { north: [], south: [], east: [], west: [] };
  for (const d of street.doors) {
    if (d.tile.y === H - 1) used.south.push(d.tile.x);
    if (d.tile.y === 0) used.north.push(d.tile.x);
  }
  const rows = Math.min(H, NEIGHBOURHOOD_ROWS);
  /** The wall tile and the tile in front of it, `n` along the wall. */
  const spot = (side: WalkSide, n: number) =>
    side === "north"
      ? { wall: { x: n, y: 0 }, front: { x: n, y: 1 } }
      : side === "south"
        ? { wall: { x: n, y: H - 1 }, front: { x: n, y: H - 2 } }
        : side === "west"
          ? { wall: { x: 0, y: n }, front: { x: 1, y: n } }
          : { wall: { x: W - 1, y: n }, front: { x: W - 2, y: n } };
  const ok = (side: WalkSide, n: number) => {
    const { wall, front } = spot(side, n);
    const k = at(front.x, front.y);
    return (
      used[side].every((u) => Math.abs(u - n) >= EXIT_SPACING) &&
      street.collide[at(wall.x, wall.y)] &&
      deco[at(wall.x, wall.y)] === EMPTY &&
      reach.has(k) &&
      deco[k] === EMPTY &&
      !fronts.has(k) &&
      !people.has(k)
    );
  };
  const place = (exit: WalkExit, side: WalkSide, i: number, of: number): boolean => {
    const across = side === "north" || side === "south";
    const length = across ? W : rows;
    // Spread along the wall, from the middle out: one exit in the middle, two at thirds.
    const target = Math.round(((i + 1) * (length - 1)) / (of + 1));
    for (let d = 0; d < length; d++) {
      const n = [target + d, target - d].find((c) => c >= 1 && c <= length - 2 && ok(side, c));
      if (n === undefined) continue;
      used[side].push(n);
      const { wall } = spot(side, n);
      const arrow = WALK_ARROWS[side];
      const facing = EXIT_FACING[side];
      deco[at(wall.x, wall.y)] = T.walkExit;
      doors.push({
        tile: wall,
        target: "walk",
        label: `${arrow} ${exit.name}`,
        walk: exit.key,
        ...(facing ? { facing } : {}),
      });
      const km = (exit.metres / 1000).toFixed(1);
      const text = `${arrow} ${exit.name}. ${km} km paidal, ~${exit.minutes} min. ${exit.note}.`;
      for (const o of [-1, 1]) {
        const t = across ? { x: wall.x + o, y: wall.y } : { x: wall.x, y: wall.y + o };
        if (deco[at(t.x, t.y)] !== EMPTY) continue;
        deco[at(t.x, t.y)] = T.walkSign;
        signs.push({ tile: t, text });
      }
      return true;
    }
    return false;
  };
  for (const side of SIDES) {
    const here = exits.filter((e) => e.side === side);
    // Buildings can wall off an edge; then the exit goes in the nearest wall that is open.
    here.forEach((exit, i) => {
      FALLBACK[side].some((s, j) => place(exit, s, j === 0 ? i : 0, j === 0 ? here.length : 1));
    });
  }
  return { ...street, deco, doors, signs };
}

/**
 * A signboard near where the Player arrives saying the market is down the road: on an open
 * tile whose eight neighbours are all open, so it never closes a way through.
 */
export function pointTo(street: Street, market: string): Street {
  const { width: W, spawn } = street;
  const at = (x: number, y: number) => y * W + x;
  const busy = new Set([
    ...street.npcs.map((n) => at(n.tile.x, n.tile.y)),
    ...street.doors.map((d) => at(doorFront(d).x, doorFront(d).y)),
    at(spawn.x, spawn.y),
  ]);
  const open = (x: number, y: number) =>
    x > 0 &&
    y > 0 &&
    x < W - 1 &&
    y < street.height - 1 &&
    !street.collide[at(x, y)] &&
    street.deco[at(x, y)] === EMPTY;
  for (let d = 2; d < 8; d++)
    for (const [x, y] of [
      [spawn.x - d, spawn.y + 1],
      [spawn.x + d, spawn.y + 1],
      [spawn.x - d, spawn.y + 2],
      [spawn.x + d, spawn.y + 2],
    ] as const) {
      if (!open(x, y) || busy.has(at(x, y))) continue;
      let loose = true;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!open(x + dx, y + dy)) loose = false;
      if (!loose) continue;
      const deco = [...street.deco];
      const collide = [...street.collide];
      deco[at(x, y)] = T.signboard;
      collide[at(x, y)] = true;
      const text = `${market} ↓ Seedha neeche, road ke us paar. Bargain ki taiyaari karke jaana.`;
      return { ...street, deco, collide, signs: [...street.signs, { tile: { x, y }, text }] };
    }
  return street;
}
