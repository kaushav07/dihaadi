import { companies } from "../companies";
import type { Outlet, OutletKind } from "../schema/world";
import { addBooths } from "./booths";
import { districtOf } from "./district";
import { LOCAL_SPRITES, localCount, localLineSet, localsFor } from "./locals";
import { outletsFor } from "./outlets";
import { type Rng, seededRng } from "./random";
import { NPC_SPRITES, T } from "./tiles";
import { districtLayout, restyleMarket } from "./town";
import { addTransportSpots } from "./transport-spots";

/**
 * The outdoor neighbourhood around a place (ADR 0007), generated from the place's id so
 * it is the same for every Player with nothing to download. Pure: no Phaser, no DOM.
 */

/** The places that have a neighbourhood: a residential Area, an office hub or a metro station. */
export type StreetPlace = { kind: "area" | "hub" | "station"; id: string };
export type Theme = "residential" | "office" | "station";
export type GridTile = { x: number; y: number };

/**
 * Where a door leads: the Player's Home, an office tower, the station interior, an Outlet,
 * a Zone's gate (a market or landmark), or (inside a building or Zone) back out to the street.
 */
export type DoorTarget =
  | "home"
  | "interior"
  | "station"
  | "outlet"
  | "exit"
  | "zone"
  | "metro"
  | "shop"
  | "hall"
  | "walk";
/**
 * `outlet` is the index into the neighbourhood's `outlets` when the target is "outlet".
 * Doors face down (the Player walks up into them) unless `facing` says otherwise: "up" for an
 * exit in a room's bottom wall, "left" or "right" for a street exit in a side wall. `zone` is the Zone id when the target is "zone". `metro` names a
 * fixture inside a metro station when the target is "metro" (see shared/world/station.ts).
 */
/** Which way a door's front is from it; unset is down. */
export type DoorFacing = "up" | "left" | "right";
export type StreetDoor = {
  tile: GridTile;
  target: DoorTarget;
  label: string;
  outlet?: number;
  facing?: DoorFacing;
  zone?: string;
  /** The street next door, e.g. `area:defence-colony`, when the target is "walk" (shared/walks.ts). */
  walk?: string;
  metro?: string;
  /** A mall shop's name, when the target is "shop" (its door in a mall). */
  shop?: string;
};
/**
 * A person standing in the street. `lineSetId` is "<theme>.<character>" in data/world/npc-lines.json.
 * Someone who stays put can hold one `facing` (at a desk, in a queue); `seated` people sit on a chair.
 * `name` and `lines`, when given, are what they say instead of their line set (a market hawker).
 */
export type StreetNpc = {
  tile: GridTile;
  sprite: number;
  lineSetId: string;
  wander: boolean;
  facing?: "up" | "down" | "left" | "right";
  seated?: boolean;
  name?: string;
  lines?: string[];
  /** An animal lying down: a cow sitting in the road ("sit") or a dog asleep ("sleep"). */
  pose?: "sit" | "sleep";
  /** A pet on a walk: the index in `npcs` of the person walking it, whom it follows. */
  owner?: number;
  /** A side quest giver: the quest's id (data/quests). Talking opens the quest. */
  quest?: string;
  /** One of the recurring friends (src/shared/social/friends.ts). Talking opens what you can do together. */
  friend?: string;
  /** Someone at a counter (a mall shop): the shop id whose menu talking opens. */
  shop?: string;
  /** Part of a street event's cast (a baraat, a convoy): the event's id. */
  event?: string;
};
/** Text the Player reads by facing the tile (a signboard or a shop front). */
export type StreetSign = { tile: GridTile; text: string };
/** A building's footprint, so the scene can outline it and shade under the roof. */
export type StreetBuilding = { x: number; y: number; w: number; h: number; roofRows: number };

export type Neighbourhood = {
  theme: Theme;
  width: number;
  height: number;
  /** Row-major tile ids, one per tile, never EMPTY. */
  ground: number[];
  /** Walls and roofs, or EMPTY. */
  build: number[];
  /** Overlay tiles (trees, doors, awnings, autos...), or EMPTY. */
  deco: number[];
  /** True where nobody can stand. */
  collide: boolean[];
  buildings: StreetBuilding[];
  doors: StreetDoor[];
  npcs: StreetNpc[];
  signs: StreetSign[];
  /** The Outlets along the market strip, in door order of their `outlet` index. */
  outlets: Outlet[];
  /** Where the Player appears when arriving by metro. */
  spawn: GridTile;
};

/** What a walkable grid map has, outdoors or in: everything but the neighbourhood's theme and Outlets. */
export type WalkMap = Omit<Neighbourhood, "theme" | "outlets">;

export type NeighbourhoodOptions = {
  /** Only the Player's own Home Area has their building, with a door to Home. */
  isHomeArea?: boolean;
  /** Display name for signs, for example "Laxmi Nagar". Defaults to the id. */
  name?: string;
  /** The Outlets along the market strip. Defaults to the place's own (`outletsFor`). */
  outlets?: Outlet[];
};

export const EMPTY = -1;
export const NEIGHBOURHOOD_WIDTH = 40;
/** Rows of every neighbourhood before its market strip, if it has Outlets. */
export const NEIGHBOURHOOD_HEIGHT = 30;

export function themeOf(kind: StreetPlace["kind"]): Theme {
  return kind === "area" ? "residential" : kind === "hub" ? "office" : "station";
}

/** The walkable tile in front of a door: below it (GBA style), or on the side it faces. */
export function doorFront(door: { tile: GridTile; facing?: DoorFacing }): GridTile {
  const { x, y } = door.tile;
  if (door.facing === "left") return { x: x - 1, y };
  if (door.facing === "right") return { x: x + 1, y };
  return { x, y: y + (door.facing === "up" ? -1 : 1) };
}

const STEPS: GridTile[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

/** Every tile reachable on foot from `from`, as a set of `y * width + x`. */
export function reachableFrom(n: Pick<Neighbourhood, "width" | "height" | "collide">, from: GridTile): Set<number> {
  const seen = new Set<number>();
  const start = from.y * n.width + from.x;
  if (n.collide[start] !== false) return seen;
  seen.add(start);
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head] as GridTile;
    for (const s of STEPS) {
      const x = cur.x + s.x;
      const y = cur.y + s.y;
      const k = y * n.width + x;
      if (x < 0 || y < 0 || x >= n.width || y >= n.height || seen.has(k) || n.collide[k] !== false) continue;
      seen.add(k);
      queue.push({ x, y });
    }
  }
  return seen;
}

/** `walls`, when given, picks the wall tile per wall row from the top, instead of `wall` throughout. */
export type BuildingStyle = { roof: number; wall: number; wallRows: number; walls?: number[] };
export type Band = { top: number; bottom: number };

export const HOUSE_WALLS = [T.wallCream, T.wallPink, T.wallBlue];
export const HOUSE_ROOFS = [T.roofRed, T.roofTerrace, T.roofTerrace, T.roofGreen];
export const GRASSES = [T.grass, T.grass, T.grass, T.grassTufts];

/** Mutable map under construction, with helpers for painting it. */
export class Builder {
  height: number;
  rng: Rng;
  readonly ground: number[];
  readonly build: number[];
  readonly deco: number[];
  readonly collide: boolean[];
  /** Tiles kept clear: door fronts, park gates, shopkeepers' spots. */
  readonly reserved: boolean[];
  readonly buildings: StreetBuilding[] = [];
  readonly doors: StreetDoor[] = [];
  readonly signs: StreetSign[] = [];
  readonly npcs: StreetNpc[] = [];

  constructor(
    readonly width: number,
    height: number,
    rng: Rng,
  ) {
    this.height = height;
    this.rng = rng;
    const n = width * height;
    this.ground = new Array(n).fill(T.grass);
    this.build = new Array(n).fill(EMPTY);
    this.deco = new Array(n).fill(EMPTY);
    this.collide = new Array(n).fill(false);
    this.reserved = new Array(n).fill(false);
    for (let i = 0; i < n; i++) this.ground[i] = rng.pick(GRASSES);
    // A compound wall all round: nobody walks off the map.
    for (let x = 0; x < width; x++) {
      this.solid(x, 0, T.boundaryWall);
      this.solid(x, height - 1, T.boundaryWall);
    }
    for (let y = 0; y < height; y++) {
      this.solid(0, y, T.boundaryWall);
      this.solid(width - 1, y, T.boundaryWall);
    }
  }

  /**
   * Adds `rows` rows of grass under the map, opening up the old bottom wall and walling
   * the new bottom edge. Later painting uses `rng`.
   */
  extendDown(rows: number, rng: Rng): void {
    const old = this.height;
    this.rng = rng;
    for (let n = rows * this.width; n > 0; n--) {
      this.ground.push(rng.pick(GRASSES));
      this.build.push(EMPTY);
      this.deco.push(EMPTY);
      this.collide.push(false);
      this.reserved.push(false);
    }
    this.height = old + rows;
    for (let x = 1; x < this.width - 1; x++) {
      const k = this.i(x, old - 1);
      this.build[k] = EMPTY;
      this.collide[k] = false;
    }
    for (let y = old - 1; y < this.height; y++) {
      this.solid(0, y, T.boundaryWall);
      this.solid(this.width - 1, y, T.boundaryWall);
    }
    for (let x = 0; x < this.width; x++) this.solid(x, this.height - 1, T.boundaryWall);
  }

  i(x: number, y: number): number {
    return y * this.width + x;
  }

  inside(x: number, y: number): boolean {
    return x > 0 && y > 0 && x < this.width - 1 && y < this.height - 1;
  }

  groundAt(x: number, y: number): number {
    return this.ground[this.i(x, y)] ?? EMPTY;
  }

  paint(x: number, y: number, w: number, h: number, tile: number): void {
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) if (this.inside(xx, yy)) this.ground[this.i(xx, yy)] = tile;
  }

  solid(x: number, y: number, tile: number): void {
    const k = this.i(x, y);
    this.build[k] = tile;
    this.collide[k] = true;
  }

  overlay(x: number, y: number, tile: number, blocks: boolean): void {
    const k = this.i(x, y);
    this.deco[k] = tile;
    if (blocks) this.collide[k] = true;
  }

  reserve(x: number, y: number): void {
    if (this.inside(x, y)) this.reserved[this.i(x, y)] = true;
  }

  /** Open ground with nothing on it and nothing planned for it. */
  isFree(x: number, y: number): boolean {
    const k = this.i(x, y);
    return this.inside(x, y) && !this.collide[k] && !this.reserved[k] && this.deco[k] === EMPTY;
  }

  /** A building standing on `bottom`, roof above walls. Returns its footprint. */
  building(x: number, bottom: number, w: number, h: number, style: BuildingStyle): StreetBuilding {
    const y = bottom - h + 1;
    const roofRows = h - style.wallRows;
    for (let yy = y; yy <= bottom; yy++)
      for (let xx = x; xx < x + w; xx++)
        this.solid(xx, yy, yy < y + roofRows ? style.roof : (style.walls?.[yy - y - roofRows] ?? style.wall));
    const b = { x, y, w, h, roofRows };
    this.buildings.push(b);
    return b;
  }

  /** A door on a building's bottom row; with a target it leads somewhere. */
  door(x: number, y: number, tile: number, target: DoorTarget | null, label: string, outlet?: number): void {
    this.overlay(x, y, tile, true);
    this.reserve(x, y + 1);
    if (target) this.doors.push({ tile: { x, y }, target, label, ...(outlet === undefined ? {} : { outlet }) });
  }

  sign(x: number, y: number, text: string): void {
    this.signs.push({ tile: { x, y }, text });
  }

  /** A horizontal road across the map: `rows` rows, the middle one dashed when `dashed`. */
  hRoad(y: number, rows: number, dashed: boolean): void {
    this.paint(1, y, this.width - 2, rows, T.road);
    if (dashed) this.paint(1, y + Math.floor(rows / 2), this.width - 2, 1, T.roadDashH);
  }

  /** A vertical road from `top` to `bottom`, clearing anything in its way. */
  vRoad(x: number, cols: number, top: number, bottom: number, dashed: boolean): void {
    for (let y = top; y <= bottom; y++)
      for (let xx = x; xx < x + cols; xx++) {
        const g = this.groundAt(xx, y);
        if (g === T.road || g === T.roadDashH) continue;
        this.ground[this.i(xx, y)] = dashed && xx === x + Math.floor(cols / 2) ? T.roadDashV : T.road;
      }
  }

  /** Grass with a few trees, bushes and flowers, in an empty rectangle. */
  garden(x: number, y: number, w: number, h: number, density = 0.35): void {
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) {
        if (!this.isFree(xx, yy)) continue;
        this.ground[this.i(xx, yy)] = this.rng.chance(0.15) ? T.flowers : this.rng.pick(GRASSES);
        if (!this.rng.chance(density)) continue;
        this.overlay(xx, yy, this.rng.chance(0.6) ? T.tree : T.bush, true);
      }
  }

  /** Windows along a building's wall rows, skipping the tiles in `skip`. */
  windows(b: StreetBuilding, skip: Set<number>, chance = 0.7): void {
    for (let yy = b.y + b.roofRows; yy < b.y + b.h; yy++)
      for (let xx = b.x; xx < b.x + b.w; xx++) {
        if (skip.has(xx) && yy === b.y + b.h - 1) continue;
        if (this.deco[this.i(xx, yy)] === EMPTY && this.rng.chance(chance)) this.overlay(xx, yy, T.window, true);
      }
  }

  /** A black water tank somewhere on a terrace roof. */
  tank(b: StreetBuilding): void {
    if (b.roofRows < 1) return;
    this.overlay(this.rng.int(b.x, b.x + b.w - 1), this.rng.int(b.y, b.y + b.roofRows - 1), T.waterTank, true);
  }

  npc(x: number, y: number, sprite: number, lineSetId: string, wander: boolean, facing?: StreetNpc["facing"]): void {
    this.npcs.push({ tile: { x, y }, sprite, lineSetId, wander, ...(facing ? { facing } : {}) });
    this.reserve(x, y);
  }
}

// ---- Lots: the things that fill a row of the street ----

function house(b: Builder, x: number, band: Band, w: number): void {
  const { rng } = b;
  const h = Math.min(rng.int(3, 5), band.bottom - band.top + 1);
  const roof = rng.pick(HOUSE_ROOFS);
  const building = b.building(x, band.bottom, w, h, { roof, wall: rng.pick(HOUSE_WALLS), wallRows: h >= 4 ? 2 : 1 });
  const doorX = rng.int(x + (w > 2 ? 1 : 0), x + w - (w > 2 ? 2 : 1));
  b.door(doorX, band.bottom, T.houseDoor, null, "");
  b.windows(building, new Set([doorX]));
  if (roof === T.roofTerrace && rng.chance(0.7)) b.tank(building);
  b.garden(x, band.top, w, building.y - band.top, 0.4);
}

/** One or two tiles of greenery between buildings; sometimes an open gap. */
function gap(b: Builder, x: number, band: Band, w: number): void {
  b.garden(x, band.top, w, band.bottom - band.top + 1, 0.5);
}

/** Houses and gaps from `from` to `to` (inclusive) along a band. */
function houses(b: Builder, band: Band, from: number, to: number): void {
  let x = from;
  while (x <= to) {
    const left = to - x + 1;
    if (left < 3) {
      gap(b, x, band, left);
      return;
    }
    let w = Math.min(b.rng.int(3, 5), left);
    if (left - w > 0 && left - w < 3 && left <= 5) w = left;
    house(b, x, band, w);
    x += w;
    if (x <= to && b.rng.chance(0.45)) {
      gap(b, x, band, 1);
      x += 1;
    }
  }
}

export function kirana(b: Builder, x: number, band: Band, name: string): void {
  const { rng } = b;
  const building = b.building(x, band.bottom, 4, 4, { roof: T.roofTerrace, wall: rng.pick(HOUSE_WALLS), wallRows: 2 });
  for (let xx = x; xx < x + 4; xx++) {
    b.overlay(xx, band.bottom, T.kiranaAwning, true);
    b.sign(xx, band.bottom, `${name}. Udhaar kal milega, aaj nahi.`);
  }
  b.windows(building, new Set(), 0.8);
  b.tank(building);
  b.garden(x, band.top, 4, building.y - band.top, 0.4);
  b.npc(x + 1, band.bottom + 1, NPC_SPRITES.uncle, "residential.kirana-uncle", false);
}

export function chaiTapri(b: Builder, x: number, band: Band, lineSetId: string): void {
  const building = b.building(x, band.bottom, 3, 3, { roof: T.roofGreen, wall: T.wallCream, wallRows: 1 });
  for (let xx = x; xx < x + 3; xx++) {
    b.overlay(xx, band.bottom, T.chaiAwning, true);
    b.sign(xx, band.bottom, "Chai Rs 10. Cutting Rs 7. Gyaan free.");
  }
  b.garden(x, band.top, 3, building.y - band.top, 0.4);
  b.npc(x + 1, band.bottom + 1, NPC_SPRITES.student, lineSetId, false);
}

/** A fenced park with a gate on the street side, a bench and flowers. */
export function park(b: Builder, x: number, band: Band, w: number): void {
  const { rng } = b;
  for (let yy = band.top; yy <= band.bottom; yy++)
    for (let xx = x; xx < x + w; xx++) b.ground[b.i(xx, yy)] = rng.chance(0.2) ? T.flowers : rng.pick(GRASSES);
  const gate = x + Math.floor(w / 2) - 1;
  for (let xx = x; xx < x + w; xx++) {
    if (xx === gate || xx === gate + 1) {
      b.reserve(xx, band.bottom);
      continue;
    }
    b.overlay(xx, band.bottom, T.fence, true);
  }
  for (let xx = x; xx < x + w; xx += 2) b.overlay(xx, band.top, T.tree, true);
  for (let yy = band.top + 1; yy < band.bottom; yy++) {
    b.overlay(x, yy, T.bush, true);
    b.overlay(x + w - 1, yy, T.bush, true);
  }
  b.overlay(gate + 2 < x + w - 1 ? gate + 2 : gate - 1, band.top + 1, T.bench, true);
}

export function parkedAuto(b: Builder, x: number, y: number): boolean {
  if (!b.isFree(x, y) || !b.isFree(x + 1, y)) return false;
  b.overlay(x, y, T.autoFront, true);
  b.overlay(x + 1, y, T.autoBack, true);
  return true;
}

/** Lamp posts every few tiles along a footpath row, where there is room. */
export function lamps(b: Builder, y: number, every: number): void {
  for (let x = b.rng.int(2, every); x < b.width - 2; x += every) {
    if (b.groundAt(x, y) === T.footpath && b.isFree(x, y)) b.overlay(x, y, T.lamp, true);
  }
}

export function potholes(b: Builder, count: number): void {
  for (let n = 0; n < count; n++) {
    const x = b.rng.int(1, b.width - 2);
    const y = b.rng.int(1, b.height - 2);
    if (b.groundAt(x, y) === T.road && b.isFree(x, y)) b.ground[b.i(x, y)] = T.pothole;
  }
}

/** A free footpath or plaza tile near `x` on row `y`, for a signboard or a bench. */
function freeNear(b: Builder, x: number, y: number): number | null {
  for (let d = 0; d < 12; d++)
    for (const xx of [x + d, x - d]) {
      const g = b.groundAt(xx, y);
      if ((g === T.footpath || g === T.plaza) && b.isFree(xx, y)) return xx;
    }
  return null;
}

export function footpathRow(b: Builder, y: number): void {
  b.paint(1, y, b.width - 2, 1, T.footpath);
}

// ---- Themes ----

function residential(b: Builder, name: string, isHome: boolean): GridTile {
  const { rng } = b;
  const bands: Band[] = [
    { top: 1, bottom: 5 },
    { top: 10, bottom: 14 },
    { top: 20, bottom: 24 },
  ];
  for (const y of [6, 9, 15, 19, 25, 28]) footpathRow(b, y);
  b.hRoad(7, 2, false);
  b.hRoad(16, 3, true);
  b.hRoad(26, 2, false);
  const lanes = [rng.int(8, 12), rng.int(24, 29)] as const;
  for (const lx of lanes) {
    b.vRoad(lx, 2, 1, 28, false);
    for (const y of [16, 17, 18]) b.paint(lx, y, 2, 1, T.zebra);
  }
  const segments: [number, number][] = [
    [1, lanes[0] - 1],
    [lanes[0] + 2, lanes[1] - 1],
    [lanes[1] + 2, b.width - 2],
  ];

  // One special lot per (band, segment) slot; the Player's building is always mid-street.
  type Special = { w: number; place: (x: number, band: Band) => void };
  const slots = rng.shuffle(bands.flatMap((_band, bi) => segments.map((_, si) => ({ bi, si }))));
  const homeSlot = { bi: 1, si: 1 };
  const taken = new Map<string, Special>();
  const key = (s: { bi: number; si: number }) => `${s.bi}:${s.si}`;
  const home: { door: GridTile | null } = { door: null };
  if (isHome) {
    taken.set(key(homeSlot), {
      w: 5,
      place: (x, band) => {
        const building = b.building(x, band.bottom, 5, 5, {
          roof: T.roofTerrace,
          wall: rng.pick([T.wallPink, T.wallCream]),
          wallRows: 2,
        });
        const dx = x + 2;
        b.door(dx, band.bottom, T.houseDoor, "home", "Your building");
        b.windows(building, new Set([dx]), 1);
        b.tank(building);
        b.sign(dx - 1, band.bottom, "Shanti Kunj PG. Boys, girls, anyone who pays on the 1st.");
        b.sign(dx + 1, band.bottom, "Shanti Kunj PG. Gate band 11 baje. Owner ka phone off 9 baje.");
        home.door = { x: dx, y: band.bottom };
      },
    });
  }
  const free = slots.filter((s) => !taken.has(key(s)));
  const parkW = rng.int(6, 8);
  const specials: Special[] = [
    {
      w: 4,
      place: (x, band) => kirana(b, x, band, `${rng.pick(["Sharma", "Gupta", "Aggarwal", "Bansal"])} General Store`),
    },
    { w: 3, place: (x, band) => chaiTapri(b, x, band, "residential.chaiwala") },
    { w: parkW, place: (x, band) => park(b, x, band, parkW) },
  ];
  specials.forEach((sp, n) => {
    const slot = free[n];
    if (slot) taken.set(key(slot), sp);
  });

  bands.forEach((band, bi) => {
    segments.forEach(([from, to], si) => {
      const sp = taken.get(key({ bi, si }));
      if (!sp || to - from + 1 < sp.w) {
        houses(b, band, from, to);
        return;
      }
      const at = rng.int(from, to - sp.w + 1);
      sp.place(at, band);
      if (at > from) houses(b, band, from, at - 1);
      if (at + sp.w <= to) houses(b, band, at + sp.w, to);
    });
  });

  // Street furniture.
  for (const y of [15, 19]) lamps(b, y, rng.int(6, 8));
  for (const y of [6, 25]) lamps(b, y, rng.int(9, 12));
  for (let n = 0; n < 2; n++) parkedAuto(b, rng.int(2, b.width - 4), rng.pick([16, 18]));
  potholes(b, rng.int(3, 6));
  const sx = freeNear(b, rng.int(14, 26), 19);
  if (sx !== null) {
    b.overlay(sx, 19, T.signboard, true);
    b.sign(sx, 19, `Welcome to ${name}. Horn OK Please. Parking? Kahin bhi.`);
  }

  const spawn: GridTile = home.door ? doorFront({ tile: home.door }) : nearestFree(b, { x: 20, y: 19 });
  const reach = reachableFrom(b, spawn);
  const crowd = ["residential.aunty", "residential.pg-roommate", "residential.aunty", "residential.pg-roommate"];
  const sprites: Record<string, number[]> = {
    "residential.aunty": [NPC_SPRITES.aunty],
    "residential.pg-roommate": [NPC_SPRITES.student, NPC_SPRITES.officeGuy, NPC_SPRITES.officeWoman],
  };
  for (const id of crowd.slice(0, rng.int(3, 4))) {
    const t = randomFree(b, reach, spawn);
    if (t) b.npc(t.x, t.y, rng.pick(sprites[id] ?? [0]), id, true);
  }
  return spawn;
}

/**
 * The lane's regulars in a colony street: the Sabzi Wala with his thela on a footpath, and the
 * kids with a bat looking for one more player. Placed last, with their own seeded dice, so the
 * rest of the street is laid out exactly as before; never in front of a door.
 */
function mohalla(b: Builder, place: StreetPlace, spawn: GridTile): void {
  const rng = seededRng(`${place.kind}:${place.id}:mohalla`);
  const reach = reachableFrom(b, spawn);
  const fronts = new Set(b.doors.map((d) => b.i(d.tile.x, d.tile.y + 1)));
  const near = (x: number, y: number) => Math.abs(x - spawn.x) + Math.abs(y - spawn.y) < 3;
  const spot = (x: number, y: number) =>
    b.groundAt(x, y) === T.footpath && b.isFree(x, y) && reach.has(b.i(x, y)) && !fronts.has(b.i(x, y)) && !near(x, y);
  const spots: GridTile[] = [];
  for (let y = 1; y < b.height - 1; y++)
    for (let x = 1; x < b.width - 2; x++) if (spot(x, y) && spot(x + 1, y)) spots.push({ x, y });
  // The thela must not cut anything off: with it in place, only its own tile is lost.
  const fits = ({ x, y }: GridTile) => {
    const collide = [...b.collide];
    collide[b.i(x + 1, y)] = true;
    const after = reachableFrom({ width: b.width, height: b.height, collide }, spawn);
    return after.has(b.i(x, y)) && after.size === reach.size - 1;
  };
  const at = rng.shuffle(spots).find(fits);
  if (at) {
    const { x, y } = at;
    b.npc(x, y, NPC_SPRITES.uncle, "residential.sabziwala", false);
    b.overlay(x + 1, y, T.handcart, true);
    b.sign(x + 1, y, "Sabzi ka thela. Aaj ka rate mandi ke hisaab se. Dhaniya free.");
  }
  for (let tries = 0; tries < 200; tries++) {
    const x = rng.int(1, b.width - 2);
    const y = rng.int(1, b.height - 2);
    if (near(x, y) || !b.isFree(x, y) || !reach.has(b.i(x, y)) || fronts.has(b.i(x, y))) continue;
    b.npc(x, y, NPC_SPRITES.kid, "residential.gully-kids", false);
    return;
  }
}

function tower(b: Builder, x: number, band: Band, w: number, label: string): void {
  const { rng } = b;
  const h = rng.int(band.bottom - band.top - 1, band.bottom - band.top + 1);
  const wall = rng.pick([T.glass, T.glassTeal]);
  const building = b.building(x, band.bottom, w, h, { roof: T.towerRoof, wall, wallRows: 3 });
  const doorX = x + Math.floor(w / 2);
  b.door(doorX, band.bottom, T.glassDoor, "interior", label);
  b.sign(doorX - 1, band.bottom, `${label}. Visitors: ID card, selfie, aadhaar, khoon ka sample.`);
  b.garden(x, band.top, w, building.y - band.top, 0.3);
  // A few water tanks and plant rooms on the roof.
  for (let n = rng.int(1, 2); n > 0; n--) b.tank(building);
}

/** `tenants` are the Companies with offices here; the first towers carry their names. */
function office(b: Builder, name: string, tenants: string[]): GridTile {
  const { rng } = b;
  const top: Band = { top: 1, bottom: 8 };
  const bottom: Band = { top: 17, bottom: 24 };
  b.paint(1, 9, b.width - 2, 3, T.plaza);
  footpathRow(b, 12);
  b.hRoad(13, 3, true);
  footpathRow(b, 16);
  footpathRow(b, 25);
  b.hRoad(26, 2, false);
  footpathRow(b, 28);
  const xc = rng.int(17, 21);
  b.vRoad(xc, 3, 1, 28, true);
  for (const y of [13, 14, 15]) b.paint(xc - 2, y, 2, 1, T.zebra);

  const letters = rng.shuffle(["A", "B", "C", "D", "5", "9B", "10", "Infinity", "Epitome", "Ambition"]);
  let towerN = 0;
  let tenantN = 0;
  const nextLabel = () =>
    tenantN < tenants.length ? (tenants[tenantN++] as string) : `${name} Tower ${letters[towerN++ % letters.length]}`;

  // Top band: towers on the left, the food court and café on the right (or the other way).
  const left: [number, number] = [1, xc - 1];
  const right: [number, number] = [xc + 3, b.width - 2];
  const [towersSide, foodSide] = rng.chance(0.5) ? [left, right] : [right, left];
  const fillTowers = (band: Band, [from, to]: [number, number]) => {
    let x = from + rng.int(0, 1);
    while (to - x + 1 >= 6) {
      const w = Math.min(rng.int(6, 9), to - x + 1);
      tower(b, x, band, w, nextLabel());
      x += w;
      const g = rng.int(1, 2);
      b.garden(x, band.top, Math.min(g, to - x + 1), band.bottom - band.top + 1, 0.6);
      x += g;
    }
    if (x <= to) b.garden(x, band.top, to - x + 1, band.bottom - band.top + 1, 0.6);
  };
  fillTowers(top, towersSide);
  {
    const [from, to] = foodSide;
    const fw = Math.min(7, to - from - 5);
    const fx = from + rng.int(0, 1);
    const court = b.building(fx, top.bottom, fw, 4, { roof: T.roofGreen, wall: T.wallCream, wallRows: 1 });
    const awnings = [T.chaiAwning, T.kiranaAwning, T.cafeAwning];
    for (let xx = fx; xx < fx + fw; xx++) {
      b.overlay(xx, top.bottom, awnings[(xx - fx) % 3] as number, true);
      b.sign(xx, top.bottom, "Food Court. Rajma chawal Rs 180. Same rajma chawal, 'bowl' mein, Rs 420.");
    }
    b.garden(fx, top.top, fw, court.y - top.top, 0.5);
    const cx = fx + fw + 1;
    const cw = Math.min(4, to - cx + 1);
    if (cw >= 3) {
      const cafe = b.building(cx, top.bottom, cw, 4, { roof: T.roofRed, wall: T.wallBlue, wallRows: 2 });
      for (let xx = cx; xx < cx + cw; xx++) {
        b.overlay(xx, top.bottom, T.cafeAwning, true);
        b.sign(xx, top.bottom, "Third Wave Chaiffee. Cold brew Rs 380. Wi-Fi password: 'startup'.");
      }
      b.windows(cafe, new Set(), 1);
      b.garden(cx, top.top, cw, cafe.y - top.top, 0.5);
      b.garden(fx + fw, top.top, 1, top.bottom - top.top + 1, 0.7);
      if (cx + cw <= to) b.garden(cx + cw, top.top, to - cx - cw + 1, top.bottom - top.top + 1, 0.6);
    } else b.garden(fx + fw, top.top, to - fx - fw + 1, top.bottom - top.top + 1, 0.6);
    if (fx > from) b.garden(from, top.top, fx - from, top.bottom - top.top + 1, 0.6);
    // Tables on the plaza in front of the food court.
    for (let xx = fx; xx < fx + fw; xx += 3) if (b.isFree(xx, 10)) b.overlay(xx, 10, T.foodTable, true);
  }
  fillTowers(bottom, left);
  fillTowers(bottom, right);

  // Planters, lamps and benches on the plaza.
  for (let x = rng.int(2, 4); x < b.width - 2; x += rng.int(5, 7)) {
    if (b.isFree(x, 11) && b.groundAt(x, 11) === T.plaza) b.overlay(x, 11, T.tree, true);
  }
  lamps(b, 12, rng.int(6, 8));
  lamps(b, 16, rng.int(6, 8));
  lamps(b, 25, rng.int(8, 10));
  for (let n = 0; n < 3; n++) {
    const x = freeNear(b, rng.int(3, b.width - 4), 9);
    if (x !== null && b.isFree(x, 9) && b.isFree(x, 10)) b.overlay(x, 9, T.bench, true);
  }

  // Auto stand: a row of autos on the near lane and a signboard.
  const standX = rng.chance(0.5) ? rng.int(3, xc - 9) : rng.int(xc + 5, b.width - 10);
  for (let n = 0; n < 3; n++) parkedAuto(b, standX + n * 2, 13);
  const sx = freeNear(b, standX + 2, 12);
  if (sx !== null) {
    b.overlay(sx, 12, T.signboard, true);
    b.sign(sx, 12, "Auto Stand. Meter? Kaunsa meter? Cyber City se kahin bhi Rs 300.");
  }
  potholes(b, rng.int(2, 4));

  const spawn = nearestFree(b, { x: xc + 1, y: 10 });
  const reach = reachableFrom(b, spawn);
  // A guard beside the first tower door.
  const firstDoor = b.doors[0];
  if (firstDoor) {
    const gx = firstDoor.tile.x + 1;
    const gy = firstDoor.tile.y + 1;
    if (b.isFree(gx, gy) && reach.has(b.i(gx, gy))) b.npc(gx, gy, NPC_SPRITES.guard, "office.security-guard", false);
  }
  const crowd: [string, number[]][] = [
    ["office.intern", [NPC_SPRITES.student, NPC_SPRITES.officeWoman]],
    ["office.manager", [NPC_SPRITES.officeGuy]],
    ["office.hr", [NPC_SPRITES.officeWoman]],
    ["office.intern", [NPC_SPRITES.student, NPC_SPRITES.officeGuy]],
    ["office.manager", [NPC_SPRITES.officeGuy, NPC_SPRITES.officeWoman]],
  ];
  for (const [id, sprites] of crowd.slice(0, rng.int(4, 5))) {
    const t = randomFree(b, reach, spawn);
    if (t) b.npc(t.x, t.y, rng.pick(sprites), id, true);
  }
  return spawn;
}

function station(b: Builder, name: string): GridTile {
  const { rng } = b;
  const w = rng.int(6, 8) * 2;
  const x0 = 20 - w / 2;
  const roofTop = 2;
  const wallBottom = 9;
  b.building(x0, wallBottom, w, wallBottom - roofTop + 1, {
    roof: T.stationRoof,
    wall: T.stationWall,
    wallRows: 3,
    walls: [T.stationWall, T.glass, T.stationWall],
  });
  b.garden(1, 1, b.width - 2, 1, 0.2);
  const label = `${name} metro station`;
  for (const dx of [19, 20]) {
    b.door(dx, wallBottom, T.glassDoor, "station", label);
  }
  b.overlay(x0 + 1, wallBottom - 2, T.metroSign, true);
  b.overlay(x0 + w - 2, wallBottom - 2, T.metroSign, true);
  b.sign(18, wallBottom, `${label}. Kripya darwaze se hatkar khade hon. Haan, aap hi.`);
  b.sign(21, wallBottom, `${label}. Gate 2 band hai. Gate 2 hamesha band hai.`);

  // Shops either side of the station, facing the plaza.
  const shopBand: Band = { top: 1, bottom: wallBottom };
  const leftTo = x0 - 2;
  const rightFrom = x0 + w + 1;
  kirana(b, 2, shopBand, `${rng.pick(["Metro", "Jai Mata Di", "New"])} General Store`);
  b.garden(6, 1, leftTo - 5, wallBottom, 0.35);
  b.garden(leftTo + 1, 1, 1, wallBottom, 0.5);
  chaiTapri(b, b.width - 5, shopBand, "residential.chaiwala");
  b.garden(x0 + w, 1, 1, wallBottom, 0.5);
  b.garden(rightFrom, 1, b.width - 5 - rightFrom, wallBottom, 0.35);
  b.garden(x0 - 1, 1, 1, wallBottom, 0.5);
  b.garden(1, 1, 1, wallBottom, 0.5);

  // The plaza, the road in front and a row of houses across it.
  b.paint(1, 10, b.width - 2, 8, T.plaza);
  footpathRow(b, 18);
  b.hRoad(19, 3, true);
  for (const y of [19, 20, 21]) b.paint(19, y, 2, 1, T.zebra);
  footpathRow(b, 22);
  footpathRow(b, 28);
  const lane = rng.int(6, 12);
  b.vRoad(lane, 2, 23, 27, false);
  const lane2 = rng.int(28, 33);
  b.vRoad(lane2, 2, 23, 27, false);
  const band: Band = { top: 23, bottom: 27 };
  houses(b, band, 1, lane - 1);
  const parkW = rng.int(6, 8);
  const parkX = rng.int(lane + 2, lane2 - parkW);
  houses(b, band, lane + 2, parkX - 1);
  park(b, parkX, band, parkW);
  houses(b, band, parkX + parkW, lane2 - 1);
  houses(b, band, lane2 + 2, b.width - 2);

  // Flower beds either side of the entrance, planters in rows, benches, lamps, and an auto stand.
  for (const bx of [rng.int(4, 9), rng.int(25, 30)]) {
    b.paint(bx, 13, 4, 2, T.flowers);
    b.overlay(bx, 13, T.bush, true);
    b.overlay(bx + 3, 14, T.bush, true);
  }
  for (const y of [12, 15]) {
    for (let x = rng.int(2, 4); x < b.width - 2; x += rng.int(5, 7)) {
      if (x >= 17 && x <= 22) continue;
      if (b.isFree(x, y)) b.overlay(x, y, rng.chance(0.7) ? T.tree : T.bush, true);
    }
  }
  for (let n = 0; n < 3; n++) {
    const x = rng.int(3, b.width - 4);
    if (x < 17 || x > 22) if (b.isFree(x, 16)) b.overlay(x, 16, T.bench, true);
  }
  lamps(b, 18, rng.int(6, 8));
  lamps(b, 22, rng.int(7, 9));
  const standX = rng.chance(0.5) ? rng.int(2, 10) : rng.int(24, 31);
  for (let n = 0; n < 3; n++) parkedAuto(b, standX + n * 2, 19);
  const sx = freeNear(b, standX + 3, 18);
  if (sx !== null) {
    b.overlay(sx, 18, T.signboard, true);
    b.sign(sx, 18, "E-rickshaw/Auto Stand. 'Bhaiya chaloge?' 'Nahi.' 'Double denge.' 'Baitho.'");
  }
  potholes(b, rng.int(2, 5));

  const spawn = { x: 20, y: wallBottom + 1 };
  const reach = reachableFrom(b, spawn);
  for (const [x, id, sprite] of [
    [17, "station.guard", NPC_SPRITES.guard],
    [22, "station.ticket-counter", NPC_SPRITES.uncle],
  ] as const) {
    if (b.isFree(x, wallBottom + 1) && reach.has(b.i(x, wallBottom + 1))) b.npc(x, wallBottom + 1, sprite, id, false);
  }
  for (let n = rng.int(3, 5); n > 0; n--) {
    const t = randomFree(b, reach, spawn);
    if (t)
      b.npc(
        t.x,
        t.y,
        rng.pick([NPC_SPRITES.officeGuy, NPC_SPRITES.officeWoman, NPC_SPRITES.student, NPC_SPRITES.aunty]),
        "station.commuter",
        true,
      );
  }
  return spawn;
}

// ---- The market strip: Outlets below the base layout ----

/** Rows in one market unit: a band of shopfronts, the footpath they open onto, and a road. */
const MARKET_BAND = 5;
const MARKET_UNIT = MARKET_BAND + 1 + 2;

/** How wide an Outlet's lot is, by kind. */
export function outletWidth(kind: OutletKind): number {
  switch (kind) {
    case "mall":
      return 8;
    case "hotel":
      return 7;
    case "cinema":
      return 6;
    case "restaurant":
      return 5;
    default:
      return 4;
  }
}

/** A short line under each kind of Outlet's name on its shopfront. */
const QUIPS: Record<OutletKind, string[]> = {
  cafe: ["Wi-Fi password at the counter. Seat for 4 hours with one cappuccino.", "Laptop chargers: 3. Laptops: 40."],
  qsr: ["Combo badha dein? Haan, aapki EMI bhi.", "Order at the kiosk. Kiosk is 'temporarily' down since 2019."],
  restaurant: [
    "Table for two? 45 minute wait. Table for one? Also 45.",
    "Service charge is optional. Our faces are not.",
  ],
  bar: ["Happy hours 12 to 8. Sad hours after salary credit.", "Ladies night Wednesday. Uncles night every night."],
  hotel: ["Lobby AC free. Lobby chai Rs 650.", "Check-in 2 PM. Check-out 11 AM. Check bank balance anytime."],
  bookstore: ["Self-help section is self-service.", "Reading free. Photographing pages, please, no."],
  mall: ["Parking Rs 100 per hour. Window shopping free.", "Sale! Upto 70% off on things nobody wanted."],
  cinema: ["Popcorn Rs 480. Movie ticket included, sort of.", "Phones on silent. Uncle in row F, especially you."],
  sweets: ["Pure desi ghee. Pure desi calories.", "Diwali boxes booked till next Diwali."],
  bakery: ["Eggless available. Egg-full also available.", "Fresh since 6 AM. Pastries since yesterday."],
  store: ["Trial room queue: 20 minutes. Exchange queue: life.", "No bargaining. Okay, thoda sa."],
  dhaba: ["Makhan extra? Makhan always extra.", "Truckers recommend. Cardiologists don't."],
};

/** Shopfront awnings by kind; brands pick their colour on the sign, not the awning. */
const AWNINGS: Partial<Record<OutletKind, number[]>> = {
  cafe: [T.cafeAwning, T.awningGreen],
  qsr: [T.awningRed, T.awningYellow],
  restaurant: [T.awningRed, T.awningGreen, T.awningBlue],
  bar: [T.awningBlue, T.cafeAwning],
  bookstore: [T.awningGreen, T.awningBlue],
  sweets: [T.awningYellow, T.awningRed],
  bakery: [T.awningYellow, T.cafeAwning],
  store: [T.awningBlue, T.kiranaAwning],
  dhaba: [T.chaiAwning, T.awningYellow],
};

type MarketLot = { index: number; outlet: Outlet; band: number; x: number; w: number };
type MarketPlan = {
  bands: number;
  passages: number[];
  lots: MarketLot[];
  gaps: { band: number; x: number; w: number }[];
};

/** Packs the Outlets into bands either side of a passage, in order, with greenery between. */
function planMarket(outlets: Outlet[], width: number, rng: Rng): MarketPlan {
  const lots: MarketLot[] = [];
  const gaps: MarketPlan["gaps"] = [];
  const passages: number[] = [];
  let next = 0;
  for (let band = 0; next < outlets.length; band++) {
    const p = rng.int(15, width - 21);
    passages.push(p);
    for (const [from, to] of [
      [1, p - 1],
      [p + 2, width - 2],
    ] as const) {
      let x = from;
      while (next < outlets.length) {
        const outlet = outlets[next] as Outlet;
        const w = outletWidth(outlet.kind);
        if (x + w - 1 > to) break;
        lots.push({ index: next, outlet, band, x, w });
        next++;
        x += w;
        const g = Math.min(rng.int(1, 2), to - x + 1);
        if (g > 0) gaps.push({ band, x, w: g });
        x += g;
      }
      if (x <= to) gaps.push({ band, x, w: to - x + 1 });
    }
  }
  return { bands: passages.length, passages, lots, gaps };
}

/** One Outlet's shopfront on a band, door in the middle facing the footpath below. */
function outletFront(b: Builder, lot: MarketLot, band: Band): void {
  const { rng } = b;
  const { outlet, x, w } = lot;
  const bottom = band.bottom;
  const full = band.bottom - band.top + 1;
  const doorX = x + Math.floor(w / 2);
  const quip = rng.pick(QUIPS[outlet.kind]);
  let building: StreetBuilding;
  let doorTile: number = T.shopDoor;
  if (outlet.kind === "hotel") {
    building = b.building(x, bottom, w, full, { roof: T.roofTerrace, wall: T.hotelWall, wallRows: 3 });
    doorTile = T.hotelDoor;
    b.tank(building);
  } else if (outlet.kind === "mall") {
    building = b.building(x, bottom, w, full, { roof: T.towerRoof, wall: T.mallWall, wallRows: 3 });
    doorTile = T.glassDoor;
    b.tank(building);
  } else if (outlet.kind === "cinema") {
    building = b.building(x, bottom, w, full, { roof: T.roofTerrace, wall: T.cinemaWall, wallRows: 3 });
    for (let xx = x; xx < x + w; xx++) b.overlay(xx, building.y + building.roofRows, T.marquee, true);
    doorTile = T.glassDoor;
  } else {
    const h = outlet.kind === "restaurant" ? 4 : rng.int(3, 4);
    building = b.building(x, bottom, w, h, {
      roof: rng.pick([T.roofTerrace, T.roofRed, T.roofGreen]),
      wall: rng.pick(HOUSE_WALLS),
      wallRows: 2,
    });
    const awning = rng.pick(AWNINGS[outlet.kind] ?? [T.awningRed]);
    for (let xx = x; xx < x + w; xx++) {
      if (xx !== doorX) b.overlay(xx, bottom, awning, true);
      if (h >= 2 && xx !== doorX) b.overlay(xx, bottom - 1, T.shopWindow, true);
    }
    if (building.roofRows > 0 && building.w >= 4 && rng.chance(0.5)) b.tank(building);
  }
  if (building.y > band.top) b.garden(x, band.top, w, building.y - band.top, 0.35);
  b.door(doorX, bottom, doorTile, "outlet", outlet.name, lot.index);
  for (let xx = x; xx < x + w; xx++) if (xx !== doorX) b.sign(xx, bottom, `${outlet.name}. ${quip}`);
}

/** The market strip under the base layout: bands of Outlets, footpaths, roads and passages. */
function market(b: Builder, plan: MarketPlan, spawn: GridTile): void {
  const { rng } = b;
  const first = NEIGHBOURHOOD_HEIGHT;
  footpathRow(b, first - 1);
  for (let k = 0; k < plan.bands; k++) {
    const top = first + k * MARKET_UNIT;
    const band: Band = { top, bottom: top + MARKET_BAND - 1 };
    const p = plan.passages[k] as number;
    b.paint(p, band.top, 2, MARKET_BAND, T.footpath);
    footpathRow(b, band.bottom + 1);
    if (k < plan.bands - 1) b.hRoad(band.bottom + 2, 2, false);
    for (const lot of plan.lots) if (lot.band === k) outletFront(b, lot, band);
    for (const g of plan.gaps) if (g.band === k) b.garden(g.x, band.top, g.w, MARKET_BAND, 0.5);
    // The last footpath runs along the boundary wall, so a lamp there would cut it in two.
    if (k < plan.bands - 1) lamps(b, band.bottom + 1, rng.int(7, 9));
    // A planter at the top of each passage, beside it, so the way through stays open.
    if (b.isFree(p - 1, band.top) && b.groundAt(p - 1, band.top) !== T.footpath)
      b.overlay(p - 1, band.top, T.plantPot, true);
  }
  const reach = reachableFrom(b, spawn);
  for (let n = Math.min(2 + plan.bands, 5); n > 0; n--) {
    const t = randomFreeIn(b, reach, spawn, first, b.height - 2);
    if (t)
      b.npc(
        t.x,
        t.y,
        rng.pick([NPC_SPRITES.officeGuy, NPC_SPRITES.officeWoman, NPC_SPRITES.student, NPC_SPRITES.aunty]),
        "venue.customer",
        true,
      );
  }
}

/** The nearest walkable, unreserved tile to `to` (searching outward). */
export function nearestFree(b: Builder, to: GridTile): GridTile {
  for (let d = 0; d < Math.max(b.width, b.height); d++)
    for (let dy = -d; dy <= d; dy++)
      for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        const x = to.x + dx;
        const y = to.y + dy;
        if (b.isFree(x, y)) return { x, y };
      }
  return to;
}

/** A random reachable free tile at least a few steps from the spawn, or null. */
export function randomFree(b: Builder, reach: Set<number>, spawn: GridTile): GridTile | null {
  return randomFreeIn(b, reach, spawn, 1, b.height - 2);
}

/** Like `randomFree`, between rows `minY` and `maxY`. */
export function randomFreeIn(
  b: Builder,
  reach: Set<number>,
  spawn: GridTile,
  minY: number,
  maxY: number,
): GridTile | null {
  for (let tries = 0; tries < 200; tries++) {
    const x = b.rng.int(1, b.width - 2);
    const y = b.rng.int(minY, maxY);
    if (Math.abs(x - spawn.x) + Math.abs(y - spawn.y) < 3) continue;
    if (b.isFree(x, y) && reach.has(b.i(x, y))) return { x, y };
  }
  return null;
}

/** Extra passers-by on top of each layout's own: hubs and stations bustle, colonies stay calm. */
const EXTRA_CROWD: Record<Theme, [number, number]> = { residential: [0, 1], office: [3, 4], station: [3, 4] };

const PASSERS_BY: Record<Theme, [string, number[]][]> = {
  residential: [["residential.aunty", [NPC_SPRITES.aunty]]],
  office: [
    ["office.intern", [NPC_SPRITES.student, NPC_SPRITES.officeWoman]],
    ["office.manager", [NPC_SPRITES.officeGuy, NPC_SPRITES.officeWoman]],
    ["office.hr", [NPC_SPRITES.officeWoman]],
  ],
  station: [
    ["station.commuter", [NPC_SPRITES.officeGuy, NPC_SPRITES.officeWoman, NPC_SPRITES.student, NPC_SPRITES.aunty]],
  ],
};

/**
 * A few more people, scaled by the kind of place: more round towers and stations, more where
 * there is a market, and window-shoppers outside a few shops. Uses its own random numbers so
 * the layout itself is unchanged.
 */
function moreLife(b: Builder, theme: Theme, spawn: GridTile, marketBands: number, rng: Rng): void {
  const reach = reachableFrom(b, spawn);
  const doorFronts = new Set(b.doors.map((d) => b.i(doorFront(d).x, doorFront(d).y)));
  const free = (x: number, y: number) =>
    b.isFree(x, y) &&
    reach.has(b.i(x, y)) &&
    !doorFronts.has(b.i(x, y)) &&
    Math.abs(x - spawn.x) + Math.abs(y - spawn.y) >= 3;
  const [lo, hi] = EXTRA_CROWD[theme];
  for (let n = rng.int(lo, hi); n > 0; n--) {
    for (let tries = 0; tries < 200; tries++) {
      const x = rng.int(1, b.width - 2);
      const y = rng.int(1, NEIGHBOURHOOD_HEIGHT - 2);
      if (!free(x, y)) continue;
      const [id, sprites] = rng.pick(PASSERS_BY[theme]);
      b.npc(x, y, rng.pick(sprites), id, true);
      break;
    }
  }
  if (marketBands === 0) return;
  for (let n = Math.min(marketBands + 1, 4); n > 0; n--) {
    for (let tries = 0; tries < 200; tries++) {
      const x = rng.int(1, b.width - 2);
      const y = rng.int(NEIGHBOURHOOD_HEIGHT, b.height - 2);
      if (!free(x, y)) continue;
      b.npc(
        x,
        y,
        rng.pick([NPC_SPRITES.officeGuy, NPC_SPRITES.officeWoman, NPC_SPRITES.student, NPC_SPRITES.aunty]),
        rng.pick(["venue.shopper", "venue.customer"]),
        true,
      );
      break;
    }
  }
  // Window-shoppers: someone standing beside a shop door, looking in.
  const shops = rng.shuffle(b.doors.filter((d) => d.target === "outlet")).slice(0, 3);
  for (const d of shops) {
    const x = d.tile.x + 1;
    const y = d.tile.y + 1;
    if (free(x, y))
      b.npc(x, y, rng.pick([NPC_SPRITES.aunty, NPC_SPRITES.student, NPC_SPRITES.uncle]), "venue.shopper", false, "up");
  }
}

/**
 * The street's own people (locals.ts): rickshaw wallahs in Chandni Chowk, aspirants in
 * Mukherjee Nagar, techies in Cyber City. Own seed, so every other person stays where they were.
 */
function addLocals(b: Builder, place: StreetPlace, spawn: GridTile, rng: Rng): void {
  const kinds = localsFor(place);
  const count = localCount(kinds.length, rng.next());
  if (count === 0) return;
  const reach = reachableFrom(b, spawn);
  const doorFronts = new Set(b.doors.map((d) => b.i(doorFront(d).x, doorFront(d).y)));
  for (let n = 0; n < count; n++) {
    // The first kind is the most typical: it turns up twice as often.
    const kind = (n < kinds.length ? kinds[n] : rng.pick([kinds[0], ...kinds])) as (typeof kinds)[number];
    for (let tries = 0; tries < 200; tries++) {
      const x = rng.int(1, b.width - 2);
      const y = rng.int(1, b.height - 2);
      if (!b.isFree(x, y) || !reach.has(b.i(x, y)) || doorFronts.has(b.i(x, y))) continue;
      if (Math.abs(x - spawn.x) + Math.abs(y - spawn.y) < 3) continue;
      b.npc(x, y, LOCAL_SPRITES[kind], localLineSet(kind), true);
      break;
    }
  }
}

/** The neighbourhood for a place. Same place and options, same map. */
export function generateNeighbourhood(place: StreetPlace, opts: NeighbourhoodOptions = {}): Neighbourhood {
  const theme = themeOf(place.kind);
  const rng = seededRng(`${place.kind}:${place.id}`);
  const b = new Builder(NEIGHBOURHOOD_WIDTH, NEIGHBOURHOOD_HEIGHT, rng);
  const name = opts.name ?? place.id;
  const district = districtOf(place);
  const tenants = companies.filter((c) => c.officeHubId === place.id).map((c) => c.name);
  const spawn =
    district !== "south-delhi"
      ? districtLayout(b, theme, district, name, { isHome: opts.isHomeArea === true, tenants })
      : theme === "residential"
        ? residential(b, name, opts.isHomeArea === true)
        : theme === "office"
          ? office(b, name, tenants)
          : station(b, name);
  const outlets = opts.outlets ?? outletsFor(place);
  let bands = 0;
  if (outlets.length > 0) {
    const mrng = seededRng(`${place.kind}:${place.id}:market`);
    const plan = planMarket(outlets, b.width, mrng);
    b.extendDown(plan.bands * MARKET_UNIT - 1, mrng);
    market(b, plan, spawn);
    restyleMarket(b, district, NEIGHBOURHOOD_HEIGHT, seededRng(`${place.kind}:${place.id}:paint`));
    bands = plan.bands;
  }
  addBooths(b, spawn, seededRng(`${place.kind}:${place.id}:booths`), { minY: 2, maxY: NEIGHBOURHOOD_HEIGHT - 2 });
  addTransportSpots(b, place, spawn, seededRng(`${place.kind}:${place.id}:transport`));
  moreLife(b, theme, spawn, bands, seededRng(`${place.kind}:${place.id}:people`));
  if (theme === "residential") mohalla(b, place, spawn);
  addLocals(b, place, spawn, seededRng(`${place.kind}:${place.id}:locals`));
  return {
    theme,
    width: b.width,
    height: b.height,
    ground: b.ground,
    build: b.build,
    deco: b.deco,
    collide: b.collide,
    buildings: b.buildings,
    doors: b.doors,
    npcs: b.npcs,
    signs: b.signs,
    outlets,
    spawn,
  };
}
