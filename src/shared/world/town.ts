import type { District } from "./district";
import {
  type Band,
  type Builder,
  chaiTapri,
  doorFront,
  EMPTY,
  GRASSES,
  type GridTile,
  HOUSE_WALLS,
  kirana,
  park,
  potholes,
  randomFree,
  reachableFrom,
  type StreetBuilding,
  type Theme,
} from "./neighbourhood";
import type { Rng } from "./random";
import { NPC_SPRITES, T } from "./tiles";

/**
 * Street layouts by district (see district.ts). Each district has a look (walls, roofs, trees,
 * paving) and a grammar for its streets: Old Delhi's winding gullies, Lutyens' boulevards and
 * roundabout, Gurugram's expressway under the metro viaduct, Noida's sector grid, Dwarka's walled
 * societies and so on. The same grammar lays out a residential Area, an office hub and the
 * streets round a metro station, so a district reads the same whichever of them the Player is in.
 *
 * Every layout keeps the rules of a neighbourhood: streets run the full width, each band of
 * buildings has a way through it, the bottom row (28) is open for the market strip and the zone
 * gates, and every door with somewhere to go faces a street.
 */

/** The bottom row of every layout: the last street ends on it. */
const LAST_ROW = 28;

/** How a district looks, tile by tile. */
type Look = {
  grass: number[];
  /** The kerb rows of a wide street, and the edge of a narrow one. */
  footpath: number;
  /** A one-tile lane between buildings. */
  lane: number;
  walls: number[];
  roofs: number[];
  door: number;
  /** Overlays for a wall, picked per tile: windows, jharokhas, balconies... */
  windows: number[];
  trees: number[];
  /** Chance a gap of greenery follows a building. */
  gaps: number;
  /** Building height, in tiles, before the band's own height caps it. */
  height: [number, number];
  /** Plaza paving in front of a metro station. */
  plaza: number;
};

const LOOKS: Record<Exclude<District, "south-delhi">, Look> = {
  "old-delhi": {
    grass: [T.dust, T.dust, T.dryGrass],
    footpath: T.cobbles,
    lane: T.cobbles,
    walls: [T.haveliWall, T.haveliWallRed, T.haveliWall, T.wallPink],
    roofs: [T.haveliRoof, T.haveliRoof, T.roofTerrace],
    door: T.archDoor,
    windows: [T.jharokha, T.window, T.jharokha],
    trees: [T.neemTree, T.bush],
    gaps: 0.05,
    height: [4, 6],
    plaza: T.marketFloor,
  },
  lutyens: {
    grass: [T.lawn, T.lawn, T.grass],
    footpath: T.sandstoneFloor,
    lane: T.gravelPath,
    walls: [T.bungalowWall],
    roofs: [T.bungalowRoof],
    door: T.houseDoor,
    windows: [T.window],
    trees: [T.neemTree, T.jamunTree, T.neemTree, T.tree],
    gaps: 0.6,
    height: [3, 4],
    plaza: T.sandstoneFloor,
  },
  "east-delhi": {
    grass: [T.grass, T.grassTufts, T.dryGrass],
    footpath: T.footpath,
    lane: T.road,
    walls: [T.wallPink, T.wallBlue, T.wallCream, T.wallPink],
    roofs: [T.roofTerrace],
    door: T.shopDoor,
    windows: [T.window, T.balcony, T.coachingBoard, T.window],
    trees: [T.bush, T.tree],
    gaps: 0.05,
    height: [4, 6],
    plaza: T.plaza,
  },
  dwarka: {
    grass: [T.grass, T.grass, T.grassTufts],
    footpath: T.footpath,
    lane: T.road,
    walls: [T.apartmentWall],
    roofs: [T.roofTerrace],
    door: T.houseDoor,
    windows: [T.window, T.balcony],
    trees: [T.gulmohar, T.tree, T.ashokaTree],
    gaps: 0.4,
    height: [4, 6],
    plaza: T.plaza,
  },
  gurugram: {
    grass: [T.lawn, T.grass, T.grassTufts],
    footpath: T.redPavers,
    lane: T.road,
    walls: [T.mirrorGlass, T.glassTeal, T.mirrorGlass, T.glass],
    roofs: [T.towerRoof],
    door: T.glassDoor,
    windows: [],
    trees: [T.ashokaTree, T.ashokaTree, T.bush],
    gaps: 0.5,
    height: [6, 8],
    plaza: T.plaza,
  },
  noida: {
    grass: [T.grass, T.grass, T.grassTufts],
    footpath: T.redPavers,
    lane: T.road,
    walls: [T.wallCream, T.wallBlue, T.wallCream, T.builderWall],
    roofs: [T.roofTerrace, T.roofTerrace, T.roofRed],
    door: T.houseDoor,
    windows: [T.window, T.window, T.balcony],
    trees: [T.ashokaTree, T.tree, T.bush],
    gaps: 0.35,
    height: [3, 5],
    plaza: T.redPavers,
  },
  "greater-noida": {
    grass: [T.lawn, T.grass, T.grassTufts, T.flowers],
    footpath: T.redPavers,
    lane: T.road,
    walls: [T.wallBlue, T.apartmentWall, T.wallCream],
    roofs: [T.roofGreen, T.roofTerrace],
    door: T.houseDoor,
    windows: [T.window, T.balcony],
    trees: [T.gulmohar, T.ashokaTree, T.gulmohar, T.tree],
    gaps: 0.7,
    height: [3, 5],
    plaza: T.redPavers,
  },
  ghaziabad: {
    grass: [T.dust, T.dryGrass, T.dust],
    footpath: T.footpath,
    lane: T.road,
    walls: [T.builderWall, T.builderWall, T.builderWall, T.wallCream],
    roofs: [T.roofTerrace],
    door: T.houseDoor,
    windows: [T.balcony, T.balcony, T.window],
    trees: [T.bush, T.tree],
    gaps: 0.1,
    height: [5, 6],
    plaza: T.plaza,
  },
  faridabad: {
    grass: [T.dryGrass, T.dryGrass, T.dust],
    footpath: T.footpath,
    lane: T.dust,
    walls: [T.wallCream, T.wallPink, T.builderWall],
    roofs: [T.roofTerrace, T.roofGreen],
    door: T.houseDoor,
    windows: [T.window],
    trees: [T.neemTree, T.bush],
    gaps: 0.3,
    height: [3, 4],
    plaza: T.plaza,
  },
};

/** A run of rows that is a street, top to bottom, with each row's tile. */
type StreetRun = { y: number; rows: number[] };
/** A vertical way through: an avenue through everything, or a lane through one band. */
type Lane = { x: number; w: number; tile: number; dashed?: boolean };
type Plan = { streets: StreetRun[]; bands: Band[]; avenues: Lane[]; lanes: Lane[][] };
type Slot = { bi: number; band: Band; from: number; to: number };

/** Everything a district's layout needs while it builds. */
type Ctx = {
  b: Builder;
  rng: Rng;
  d: Exclude<District, "south-delhi">;
  look: Look;
  name: string;
  /** Tiles that are part of a street, avenue, lane, roundabout or diagonal. */
  street: boolean[];
  /** Tiles a lot must not build on (diagonals and roundabouts carve through blocks). */
  paved: boolean[];
  plan: Plan;
};

const R = T.road;
const D = T.roadDashH;

// ---- Laying out the streets ----

/**
 * Stacks bands and streets from `top` down to row 28, cycling through the district's street
 * kinds and band heights, and ending on `last`, whose bottom row is row 28.
 */
function rows(
  top: number,
  startWithStreet: boolean,
  streets: number[][],
  heights: number[],
  last: number[],
): Pick<Plan, "streets" | "bands"> {
  const out: Pick<Plan, "streets" | "bands"> = { streets: [], bands: [] };
  let y = top;
  let si = 0;
  if (startWithStreet) {
    // The district's first street, or its narrowest if the first leaves no room for a band.
    const narrowest = [...streets].sort((p, q) => p.length - q.length)[0] as number[];
    const first = streets[0] as number[];
    const s = LAST_ROW + 1 - top - first.length >= 4 + last.length ? first : narrowest;
    out.streets.push({ y, rows: s });
    y += s.length;
    si = 1;
  }
  for (let k = 0; ; k++) {
    const s = streets[si++ % streets.length] as number[];
    const left = LAST_ROW + 1 - y;
    // A band may shrink a little so one more street fits above the last.
    const bh = Math.min(heights[k % heights.length] as number, left - s.length - 3 - last.length);
    if (bh < 4) {
      out.bands.push({ top: y, bottom: LAST_ROW - last.length });
      out.streets.push({ y: LAST_ROW + 1 - last.length, rows: last });
      return out;
    }
    out.bands.push({ top: y, bottom: y + bh - 1 });
    out.streets.push({ y: y + bh, rows: s });
    y += bh + s.length;
  }
}

/** Lanes through a band, at least `min` of them, spaced apart and clear of the avenues. */
function randomLanes(rng: Rng, avenues: Lane[], count: number, w: number, tile: number): Lane[] {
  const out: Lane[] = [];
  const clear = (x: number) =>
    [...avenues, ...out].every((l) => x + w + 3 <= l.x || x >= l.x + l.w + 3) && x >= 4 && x + w <= 36;
  for (let tries = 0; out.length < count && tries < 100; tries++) {
    const x = rng.int(4, 36 - w);
    if (clear(x)) out.push({ x, w, tile });
  }
  return out.sort((a, b) => a.x - b.x);
}

/** The district's streets for rows `top` to 28. */
function planFor(d: Ctx["d"], rng: Rng, look: Look, top: number, startWithStreet: boolean): Plan {
  const fp = look.footpath;
  const lanesFor = (bands: Band[], avenues: Lane[], count: () => number, w: () => number, tile: number) =>
    bands.map(() => randomLanes(rng, avenues, count(), w(), tile));
  switch (d) {
    case "old-delhi": {
      // Gullies: one-tile cobbled lanes, a two-tile bazaar, and side lanes that never line up.
      const r = rows(top, startWithStreet, [[T.cobbles, T.cobbles], [T.cobbles]], [5, 4, 4], [T.cobbles]);
      return {
        ...r,
        avenues: [],
        lanes: lanesFor(
          r.bands,
          [],
          () => rng.int(2, 3),
          () => 1,
          T.cobbles,
        ),
      };
    }
    case "lutyens": {
      // Wide boulevards with sandstone kerbs, crossing at a roundabout on one great avenue.
      const r = rows(
        top,
        startWithStreet,
        [
          [fp, R, D, R, fp],
          [R, R],
        ],
        [7, 6],
        [R, fp],
      );
      const avenues: Lane[] = [{ x: 18, w: 4, tile: R }];
      return { ...r, avenues, lanes: r.bands.map(() => []) };
    }
    case "gurugram": {
      // Superblocks off a six-lane road; the metro viaduct runs down its middle.
      const r = rows(
        top,
        startWithStreet,
        [
          [fp, R, R, D, R, R, fp],
          [R, R],
        ],
        [7, 6],
        [R, R, fp],
      );
      const avenues: Lane[] = [{ x: rng.int(11, 14), w: 3, tile: R, dashed: true }];
      return {
        ...r,
        avenues,
        lanes: lanesFor(
          r.bands,
          avenues,
          () => 1,
          () => 2,
          R,
        ),
      };
    }
    case "noida": {
      // A sector grid: straight roads both ways, evenly spaced.
      const r = rows(top, startWithStreet, [[fp, R, R, fp]], [7], [R, fp]);
      const avenues: Lane[] = [
        { x: 13, w: 2, tile: R },
        { x: 26, w: 2, tile: R },
      ];
      return { ...r, avenues, lanes: r.bands.map(() => []) };
    }
    case "greater-noida": {
      // The same grid, wider and emptier.
      const r = rows(top, startWithStreet, [[fp, R, D, R, fp]], [8], [R, R, fp]);
      const avenues: Lane[] = [{ x: 19, w: 3, tile: R, dashed: true }];
      return { ...r, avenues, lanes: r.bands.map(() => []) };
    }
    case "dwarka": {
      // Sector roads round walled societies, and a service lane.
      const r = rows(top, startWithStreet, [[fp, R, D, R, fp]], [10, 8], [R, R, fp]);
      const avenues: Lane[] = [{ x: 19, w: 3, tile: R, dashed: true }];
      return { ...r, avenues, lanes: r.bands.map(() => []) };
    }
    case "ghaziabad": {
      // One loud market road, narrower roads either side, lanes between builder floors.
      const r = rows(
        top,
        startWithStreet,
        [
          [R, R],
          [fp, R, D, R, fp],
        ],
        [5, 6],
        [R, fp],
      );
      return {
        ...r,
        avenues: [],
        lanes: lanesFor(
          r.bands,
          [],
          () => rng.int(1, 2),
          () => 2,
          R,
        ),
      };
    }
    case "faridabad": {
      // A dusty truck road splits the houses from the sheds.
      const r = rows(
        top,
        startWithStreet,
        [
          [R, R],
          [fp, R, R, fp],
        ],
        [7, 6],
        [R, fp],
      );
      const avenues: Lane[] = [{ x: 26, w: 3, tile: T.dust }];
      return {
        ...r,
        avenues,
        lanes: lanesFor(
          r.bands,
          avenues,
          () => 1,
          () => 2,
          R,
        ),
      };
    }
    case "east-delhi": {
      // Everything at once: lanes of every width, a main road, and side lanes going any which way.
      const r = rows(top, startWithStreet, [[R], [fp, R, D, R, fp], [R, R]], [4, 5, 4], [R, fp]);
      return {
        ...r,
        avenues: [],
        lanes: lanesFor(
          r.bands,
          [],
          () => rng.int(2, 3),
          () => rng.int(1, 2),
          R,
        ),
      };
    }
  }
}

function paintStreets(ctx: Ctx): void {
  const { b, plan } = ctx;
  const mark = (x: number, y: number, tile: number) => {
    if (!b.inside(x, y)) return;
    const k = b.i(x, y);
    b.ground[k] = tile;
    ctx.street[k] = true;
    ctx.paved[k] = true;
  };
  for (const s of plan.streets)
    s.rows.forEach((tile, j) => {
      for (let x = 1; x < b.width - 1; x++) mark(x, s.y + j, tile);
    });
  const top = plan.streets[0]?.y ?? 1;
  const first = Math.min(top, plan.bands[0]?.top ?? top);
  for (const a of plan.avenues)
    for (let y = first; y <= LAST_ROW; y++)
      for (let x = a.x; x < a.x + a.w; x++) {
        const g = b.groundAt(x, y);
        if (g === R || g === D) continue;
        mark(x, y, a.dashed && x === a.x + Math.floor(a.w / 2) ? T.roadDashV : a.tile);
      }
  plan.bands.forEach((band, bi) => {
    for (const l of plan.lanes[bi] ?? [])
      for (let y = band.top; y <= band.bottom; y++) for (let x = l.x; x < l.x + l.w; x++) mark(x, y, l.tile);
  });
}

/** Lots between the avenues and lanes on each band. */
function slotsOf(plan: Plan): Slot[] {
  const out: Slot[] = [];
  plan.bands.forEach((band, bi) => {
    const cuts = [...plan.avenues, ...(plan.lanes[bi] ?? [])].sort((a, c) => a.x - c.x);
    let from = 1;
    for (const c of cuts) {
      if (c.x - 1 >= from) out.push({ bi, band, from, to: c.x - 1 });
      from = c.x + c.w;
    }
    if (from <= 38) out.push({ bi, band, from, to: 38 });
  });
  return out;
}

/** Paints a carved way (a roundabout's ring, a diagonal) as street. */
function carve(ctx: Ctx, x: number, y: number, tile: number): void {
  const { b } = ctx;
  if (!b.inside(x, y) || y > LAST_ROW) return;
  const k = b.i(x, y);
  b.ground[k] = tile;
  ctx.street[k] = true;
  ctx.paved[k] = true;
}

/** A roundabout: a ring of road round a hedged island with a statue and a fountain. */
function roundabout(ctx: Ctx, cx: number, cy: number): void {
  const { b } = ctx;
  for (let y = Math.floor(cy - 4); y <= cy + 4; y++)
    for (let x = Math.floor(cx - 4); x <= cx + 4; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < 3.6 && !ctx.street[b.i(x, y)]) carve(ctx, x, y, R);
    }
  for (let y = Math.floor(cy - 2); y <= cy + 2; y++)
    for (let x = Math.floor(cx - 2); x <= cx + 2; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d >= 1.6 || !b.inside(x, y)) continue;
      b.ground[b.i(x, y)] = T.lawn;
      if (d < 0.8) b.overlay(x, y, x < cx ? T.statue : T.fountain, true);
      else b.solid(x, y, T.hedge);
    }
  const sx = Math.round(cx);
  b.sign(Math.floor(cx) - 1, Math.round(cy), "Gol chakkar. Sab gaadiyan ghoomti rahengi. Exit? Agle janam mein.");
  b.sign(sx, Math.round(cy), "Statue. Kaun hai? Pata nahi. Kabootar jaante hain.");
}

/** A two-tile diagonal way up through a band, one step sideways per row. */
function diagonal(ctx: Ctx, band: Band, x0: number, dir: 1 | -1, tile: number): void {
  let x = x0;
  for (let y = band.bottom; y >= band.top; y--) {
    carve(ctx, x, y, tile);
    carve(ctx, x + 1, y, tile);
    x += dir;
    if (x < 2 || x > 37) return;
  }
}

// ---- Lots ----

/** True if a lot can go here: nothing built, planned or paved on it. */
function fits(ctx: Ctx, x: number, top: number, w: number, bottom: number): boolean {
  const { b } = ctx;
  for (let y = top; y <= bottom; y++)
    for (let xx = x; xx < x + w; xx++) {
      const k = b.i(xx, y);
      if (!b.inside(xx, y) || b.collide[k] || b.reserved[k] || ctx.paved[k] || b.deco[k] !== EMPTY) return false;
    }
  return true;
}

/** Grass and the district's trees in a rectangle, leaving paving alone. */
function greenery(ctx: Ctx, x: number, y: number, w: number, h: number, density: number): void {
  const { b, rng, look } = ctx;
  for (let yy = y; yy < y + h; yy++)
    for (let xx = x; xx < x + w; xx++) {
      if (!b.isFree(xx, yy) || ctx.paved[b.i(xx, yy)]) continue;
      b.ground[b.i(xx, yy)] = rng.chance(0.08) ? T.flowers : rng.pick(look.grass);
      if (rng.chance(density)) b.overlay(xx, yy, rng.pick(look.trees), true);
    }
}

/** A building in the district's style, door on the band's bottom row, with wall overlays. */
function building(
  ctx: Ctx,
  x: number,
  band: Band,
  w: number,
  opts: { wall?: number; roof?: number; door?: number; h?: number; windows?: number[] } = {},
): { b: StreetBuilding; doorX: number } {
  const { b, rng, look } = ctx;
  const full = band.bottom - band.top + 1;
  const h = Math.min(opts.h ?? rng.int(look.height[0], look.height[1]), full);
  // Tall buildings show more facade than roof.
  const wallRows = Math.max(1, h >= 5 ? h - 2 : h >= 4 ? 2 : 1);
  const roof = opts.roof ?? rng.pick(look.roofs);
  const s = b.building(x, band.bottom, w, h, { roof, wall: opts.wall ?? rng.pick(look.walls), wallRows });
  const doorX = rng.int(x + (w > 2 ? 1 : 0), x + w - (w > 2 ? 2 : 1));
  b.door(doorX, band.bottom, opts.door ?? look.door, null, "");
  const windows = opts.windows ?? look.windows;
  if (windows.length > 0)
    for (let yy = s.y + s.roofRows; yy <= band.bottom; yy++)
      for (let xx = x; xx < x + w; xx++) {
        if (b.deco[b.i(xx, yy)] !== EMPTY || !rng.chance(0.6)) continue;
        // Big flex boards only above the ground floor.
        const tile = rng.pick(windows);
        if (tile === T.coachingBoard && yy === band.bottom) continue;
        b.overlay(xx, yy, tile, true);
        if (tile === T.coachingBoard) b.sign(xx, yy, rng.pick(COACHING));
      }
  if (roof === T.roofTerrace || roof === T.haveliRoof) if (rng.chance(0.6)) b.tank(s);
  if (s.y > band.top) greenery(ctx, x, band.top, w, s.y - band.top, 0.35);
  return { b: s, doorX };
}

const COACHING = [
  "Sharma Classes. IAS, CA, Bank PO, Spoken English. 100% selection (1 student, 2009).",
  "Toppers Point. Rank 1 to Rank 1000, sabke photo humare board pe hain.",
  "Bansal Tutorials. Doubt clearing session daily. Doubt creating session also daily.",
  "Gupta IAS Academy. 'Sir ne Mains ka paper leak nahi kiya, sirf predict kiya.'",
  "Spoken English Institute. Fluent in 30 days. Pehle Hindi mein fees samjhaayenge.",
  "Excel Computer Centre. Tally, MS-Office, Python. Python is a snake? Wahi to sikhayenge.",
];

/** A shop: awning over the front, a shutter door, and a sign in the district's voice. */
function shop(ctx: Ctx, x: number, band: Band, w: number, signs: string[]): void {
  const { b, rng } = ctx;
  const { doorX } = building(ctx, x, band, w, { door: T.shopDoor, h: Math.min(4, band.bottom - band.top + 1) });
  const awning = rng.pick([T.awningRed, T.awningYellow, T.awningGreen, T.awningBlue, T.kiranaAwning]);
  const text = rng.pick(signs);
  for (let xx = x; xx < x + w; xx++) {
    if (xx === doorX) continue;
    b.deco[b.i(xx, band.bottom)] = awning;
    b.sign(xx, band.bottom, text);
  }
}

/** A bungalow in a hedged compound: lawn, big trees, a gravel path from the gate to the door. */
function bungalow(ctx: Ctx, x: number, band: Band, w: number, home: boolean): GridTile | null {
  const { b, rng } = ctx;
  const bottom = band.bottom;
  for (let y = band.top; y <= bottom; y++)
    for (let xx = x; xx < x + w; xx++) b.ground[b.i(xx, y)] = rng.chance(0.06) ? T.flowers : T.lawn;
  const doorX = x + Math.floor(w / 2);
  for (let xx = x; xx < x + w; xx++) if (xx !== doorX) b.solid(xx, bottom, T.hedge);
  for (let y = band.top; y < bottom; y++) {
    b.solid(x, y, T.hedge);
    b.solid(x + w - 1, y, T.hedge);
  }
  const h = Math.min(4, bottom - band.top - 1);
  const s = b.building(x + 1, bottom - 2, w - 2, h, { roof: T.bungalowRoof, wall: T.bungalowWall, wallRows: 1 });
  b.door(doorX, bottom - 2, T.houseDoor, home ? "home" : null, home ? "Your barsati" : "");
  b.ground[b.i(doorX, bottom - 1)] = T.gravelPath;
  b.ground[b.i(doorX, bottom)] = T.gravelPath;
  b.reserve(doorX, bottom);
  b.sign(
    doorX - 1,
    bottom,
    home ? "Barsati, Type IV bungalow. Rent: aapki aadhi salary. View: neem ka ped." : rng.pick(BUNGALOWS),
  );
  b.sign(doorX + 1, bottom, "Gate. 'Dogs on duty.' Dog: Bruno, 14 saal ka, so raha hai.");
  // Big old trees in the compound's lawn.
  for (let y = band.top; y < s.y; y++)
    for (let xx = x + 1; xx < x + w - 1; xx++)
      if (b.isFree(xx, y) && rng.chance(0.45)) b.overlay(xx, y, rng.pick([T.neemTree, T.jamunTree, T.neemTree]), true);
  return home ? { x: doorX, y: bottom - 2 } : null;
}

const BUNGALOWS = [
  "Bungalow No. 7. Hon'ble Minister. 'Janta darbar Monday 10 baje.' Monday: chhutti.",
  "Type VII bungalow. 3 acre lawn. 1 sofa for visitors. 40 visitors.",
  "Bungalow. Nameplate: 'Shri ___, IAS (Retd.)'. Retd. since 1998. Bungalow? Still here.",
  "Kothi. Mali, cook, driver, guard, sab hain. Owner? London mein.",
];

/** A walled CGHS society: a gate with a guard, a path inside, apartment blocks along it. */
function society(ctx: Ctx, x: number, band: Band, w: number, home: boolean): GridTile | null {
  const { b, rng } = ctx;
  const bottom = band.bottom;
  const right = x + w - 1;
  const gate = x + Math.floor(w / 2) - 1;
  for (let y = band.top; y <= bottom; y++)
    for (let xx = x; xx <= right; xx++) b.ground[b.i(xx, y)] = rng.pick([T.lawn, T.grass, T.lawn]);
  for (let xx = x; xx <= right; xx++) {
    b.solid(xx, band.top, T.societyWall);
    if (xx !== gate && xx !== gate + 1) b.solid(xx, bottom, T.societyWall);
  }
  for (let y = band.top; y <= bottom; y++) {
    b.solid(x, y, T.societyWall);
    b.solid(right, y, T.societyWall);
  }
  for (const gx of [gate, gate + 1]) {
    b.ground[b.i(gx, bottom)] = T.footpath;
    b.reserve(gx, bottom);
  }
  b.overlay(gate - 1, bottom, T.guardCabin, true);
  b.overlay(gate + 2, bottom, T.boomBarrier, true);
  const sName = `${rng.pick(["Shubham", "Sahyog", "Nav Sansad Vihar", "Kairali", "Vidya", "Palam", "Ekta", "Gangotri"])} Apartments`;
  b.sign(gate - 1, bottom, `${sName} (CGHS). Guard cabin. Register mein naam likho. Pen? Woh bhi likho.`);
  b.sign(
    gate + 2,
    bottom,
    `${sName}. Visitors' parking full. Residents' parking also full. Swiggy wale lift mat lena.`,
  );
  // The path just inside the wall, and apartment blocks facing it.
  for (let xx = x + 1; xx < right; xx++) b.ground[b.i(xx, bottom - 1)] = T.footpath;
  const inner: Band = { top: band.top + 1, bottom: bottom - 2 };
  const doors: number[] = [];
  let xx = x + 1 + rng.int(0, 1);
  while (right - xx >= 4) {
    const bw = Math.min(rng.int(4, 6), right - xx);
    const { doorX } = building(ctx, xx, inner, bw, {
      wall: T.apartmentWall,
      roof: T.roofTerrace,
      door: T.houseDoor,
      h: Math.min(6, inner.bottom - inner.top + 1),
      windows: [T.window, T.balcony, T.window],
    });
    doors.push(doorX);
    xx += bw;
    const g = Math.min(rng.int(1, 2), right - xx);
    greenery(ctx, xx, inner.top, g, inner.bottom - inner.top + 1, 0.5);
    xx += g;
  }
  if (xx < right) greenery(ctx, xx, inner.top, right - xx, inner.bottom - inner.top + 1, 0.5);
  // The Player's flat is in the block nearest the middle of the map.
  const mine = [...doors].sort((p, q) => Math.abs(p - 20) - Math.abs(q - 20))[0];
  if (!home || mine === undefined) return null;
  b.doors.push({ tile: { x: mine, y: inner.bottom }, target: "home", label: "Your flat" });
  b.sign(mine - 1, inner.bottom, `${sName}, Tower ${rng.pick(["A", "B", "C"])}. Lift kharaab. Aapka flat? 9th floor.`);
  return { x: mine, y: inner.bottom };
}

/** A factory shed: corrugated walls, a sawtooth roof, a chimney and a sliding gate. */
function shed(ctx: Ctx, x: number, band: Band, w: number, label: string | null): void {
  const { b, rng } = ctx;
  const full = band.bottom - band.top + 1;
  const h = Math.min(full, rng.int(4, 5));
  const s = b.building(x, band.bottom, w, h, { roof: T.shedRoof, wall: T.shedWall, wallRows: 2 });
  const doorX = x + Math.floor(w / 2);
  b.door(doorX, band.bottom, T.factoryGate, label ? "interior" : null, label ?? "");
  const name =
    label ??
    `${rng.pick(["Bharat", "Jai Hind", "Shree Ganesh", "Pioneer", "Atlas"])} ${rng.pick(["Industries", "Auto Parts", "Forgings", "Polymers"])}`;
  b.sign(doorX - 1, band.bottom, `${name}. Factory gate. No vacancy. No entry. No smoking. Chimney ko allowed hai.`);
  b.overlay(rng.int(x, x + w - 1), s.y, T.chimney, true);
  if (s.y > band.top) greenery(ctx, x, band.top, w, s.y - band.top, 0.3);
}

// ---- Districts: what fills a lot ----

/** Fills the lot at `x` (up to `room` wide) the district's way. Returns the width used. */
function lot(ctx: Ctx, x: number, band: Band, room: number, nearMarket: boolean): number {
  const { rng, look } = ctx;
  const full = band.bottom - band.top + 1;
  const greens = (w: number) => {
    greenery(ctx, x, band.top, w, full, 0.45);
    return w;
  };
  const width = (lo: number, hi: number) => {
    let w = Math.min(rng.int(lo, hi), room);
    if (room - w > 0 && room - w < lo) w = room <= hi + 2 ? room : w;
    return w;
  };
  if (room < 3) return greens(room);
  const fitOr = (w: number, then: () => void) => {
    if (!fits(ctx, x, band.top, w, band.bottom)) return greens(1);
    then();
    if (room - w < 1 || !rng.chance(look.gaps)) return w;
    greenery(ctx, x + w, band.top, 1, full, 0.5);
    return w + 1;
  };
  switch (ctx.d) {
    case "old-delhi": {
      const w = width(3, 6);
      return fitOr(w, () => {
        if (nearMarket && rng.chance(0.6)) shop(ctx, x, band, w, OLD_DELHI_SHOPS);
        else {
          const { b: s } = building(ctx, x, band, w, { h: full });
          // Wires strung over the roof edge.
          for (let xx = s.x; xx < s.x + s.w; xx++)
            if (rng.chance(0.4) && ctx.b.deco[ctx.b.i(xx, s.y)] === EMPTY) ctx.b.overlay(xx, s.y, T.wires, true);
        }
      });
    }
    case "lutyens": {
      if (room < 7 || full < 5) return greens(room);
      const w = width(8, 12);
      return fitOr(w, () => bungalow(ctx, x, band, w, false));
    }
    case "gurugram": {
      if (room < 5) return greens(room);
      const w = width(5, 8);
      return fitOr(w, () => {
        const { b: s } = building(ctx, x, band, w, { h: full, door: T.glassDoor });
        ctx.b.tank(s);
      });
    }
    case "dwarka": {
      if (room >= 9 && full >= 6) return fitOr(room, () => society(ctx, x, band, room, false));
      if (room < 4) return greens(room);
      // A lone DDA block where a society will not fit.
      const w = width(4, 6);
      return fitOr(w, () => building(ctx, x, band, w));
    }
    case "ghaziabad": {
      const w = width(3, 5);
      return fitOr(w, () => {
        if (nearMarket && rng.chance(0.7)) shop(ctx, x, band, w, GHAZIABAD_SHOPS);
        else building(ctx, x, band, w, { h: full });
      });
    }
    case "faridabad": {
      if (x >= 29 && room >= 5) {
        const w = width(5, 8);
        return fitOr(w, () => shed(ctx, x, band, w, null));
      }
      const w = width(3, 5);
      return fitOr(w, () => building(ctx, x, band, w));
    }
    case "east-delhi": {
      const w = width(3, 5);
      return fitOr(w, () => {
        if (nearMarket && rng.chance(0.4)) shop(ctx, x, band, w, EAST_DELHI_SHOPS);
        else building(ctx, x, band, w, { h: full });
      });
    }
    default: {
      const w = width(3, 5);
      return fitOr(w, () => building(ctx, x, band, w));
    }
  }
}

const OLD_DELHI_SHOPS = [
  "Paranthe Wali Gali branch. Rabri parantha Rs 90. Cholesterol free with every order.",
  "Asli Ghantewala ke padosi. Sohan halwa. 'Asli' wale hum hi hain.",
  "Shaadi card wale. 1000 card banwao, 1 chhapaai galti free.",
  "Itr ki dukaan. Gulab, khus, mitti. Mitti? Haan, barish ki khushboo.",
  "Electrical goods, Bhagirath Palace. LED, wire, aur 'China ka maal, Indian guarantee'.",
];
const GHAZIABAD_SHOPS = [
  "Mobile repair. Screen, battery, dil. Sab theek hota hai.",
  "Kapde ki dukaan. Lehenga, suit, 'branded' jeans. Brand: Levi's. Spelling: Lewis.",
  "Sweet house. Rasgulla, gulab jamun, aur 'Ghaziabad wala' attitude free.",
  "Property dealer. 2BHK, 3BHK, 'Possession next year' since 2014.",
];
const EAST_DELHI_SHOPS = [
  "Photostat, lamination, notes. Toppers' notes Rs 400. Topper ne kabhi nahi dekhe.",
  "PG/Flat available. 1 room, 4 students, 1 window, 0 sunlight.",
  "Momos corner. Veg Rs 40, paneer Rs 60. Laal chutney: unlimited, warning ke saath.",
  "Stationery and books. Old books half price. Underlining free.",
];

/** Things on the street, and what they say. Two-tile things have a second tile. */
type Furniture = { tile: number; tile2?: number; signs: string[] };

const ATM: Furniture = {
  tile: T.atm,
  signs: ["ATM. Out of cash. Since demonetisation.", "ATM. 'Transaction declined.' Guard bhi declined."],
};
const BUS_STOP: Furniture = {
  tile: T.busStop,
  signs: [
    "DTC Bus Stop. Route 534 aayegi. Kab? Yeh mat poochho.",
    "DTC Bus Stop. Bus rukegi nahi. Chalti mein chadho, pink ticket lo.",
  ],
};
const PAAN: Furniture = {
  tile: T.paanShop,
  signs: [
    "Paan shop. Meetha paan Rs 30. Gutka? Sarkari warning ke saath.",
    "Paan-beedi-cold drink. Udhaar band hai. Haan, aapke liye bhi.",
  ],
};
const POLE: Furniture = {
  tile: T.electricPole,
  signs: [
    "Bijli ka khamba. Wires: 47. Kaam ki: 3. Atki patang: 1.",
    "Pole. 'Khatra! 11000 volt.' Neeche chai ki dukaan.",
  ],
};
const E_RICKSHAW: Furniture = {
  tile: T.eRickshaw,
  signs: ["E-rickshaw. 'Metro! Metro! Metro!' Rs 10 sawari. Chaar ki jagah aath."],
};
const RICKSHAW: Furniture = {
  tile: T.cycleRickshaw,
  signs: ["Cycle rickshaw. Fatehpuri Rs 50. Traffic mein time? Bhagwan jaane."],
};
const HANDCART: Furniture = {
  tile: T.handcart,
  signs: ["Sabzi ka thela. Pyaaz Rs 60. Dhaniya free, emotional blackmail ke saath."],
};
const TRUCK: Furniture = {
  tile: T.truckFront,
  tile2: T.truckBack,
  signs: ["Truck. Horn OK Please. Use Dipper At Night. Buri nazar wale tera munh kala."],
};
const AUTO: Furniture = { tile: T.autoFront, tile2: T.autoBack, signs: [] };

const FURNITURE: Record<Ctx["d"], Furniture[]> = {
  "old-delhi": [RICKSHAW, RICKSHAW, HANDCART, POLE, POLE, PAAN, RICKSHAW, POLE],
  lutyens: [BUS_STOP, ATM],
  "east-delhi": [E_RICKSHAW, E_RICKSHAW, POLE, POLE, ATM, PAAN, BUS_STOP, E_RICKSHAW, POLE, HANDCART],
  dwarka: [BUS_STOP, ATM, AUTO, E_RICKSHAW],
  gurugram: [ATM, BUS_STOP, AUTO, AUTO],
  noida: [ATM, BUS_STOP, E_RICKSHAW, AUTO],
  "greater-noida": [BUS_STOP, ATM, E_RICKSHAW],
  ghaziabad: [E_RICKSHAW, HANDCART, POLE, AUTO, PAAN, E_RICKSHAW, POLE, ATM],
  faridabad: [TRUCK, TRUCK, POLE, PAAN, AUTO, BUS_STOP],
};

/** Places something that blocks, only if everyone round it can still reach each other. */
function placeSafely(ctx: Ctx, x: number, y: number, tiles: number[]): boolean {
  const { b } = ctx;
  if (y >= LAST_ROW) return false;
  for (let i = 0; i < tiles.length; i++) if (!b.isFree(x + i, y)) return false;
  for (let i = 0; i < tiles.length; i++) b.collide[b.i(x + i, y)] = true;
  const around: GridTile[] = [];
  for (let i = -1; i <= tiles.length; i++)
    for (const dy of [-1, 0, 1]) {
      const xx = x + i;
      const yy = y + dy;
      if ((dy !== 0 && (i < 0 || i >= tiles.length)) || !b.inside(xx, yy)) continue;
      if (!b.collide[b.i(xx, yy)]) around.push({ x: xx, y: yy });
    }
  const reach = around[0] ? reachableFrom(b, around[0]) : new Set<number>();
  const ok = around.length > 0 && around.every((t) => reach.has(b.i(t.x, t.y)));
  if (!ok) {
    for (let i = 0; i < tiles.length; i++) b.collide[b.i(x + i, y)] = false;
    return false;
  }
  tiles.forEach((t, i) => {
    b.overlay(x + i, y, t, true);
  });
  return true;
}

/** Street furniture along the kerbs of the wider streets, and wires over the lanes. */
function furnish(ctx: Ctx, count: number): void {
  const { b, rng, plan } = ctx;
  const kerbs: GridTile[] = [];
  for (const s of plan.streets) {
    const edges = s.rows.length >= 2 ? [s.y, s.y + s.rows.length - 1] : [];
    for (const y of edges) for (let x = 2; x < b.width - 2; x++) if (ctx.street[b.i(x, y)]) kerbs.push({ x, y });
  }
  const items = FURNITURE[ctx.d];
  let placed = 0;
  for (let tries = 0; placed < count && tries < count * 20 && kerbs.length > 0; tries++) {
    const t = rng.pick(kerbs);
    const f = rng.pick(items);
    const tiles = f.tile2 === undefined ? [f.tile] : [f.tile, f.tile2];
    if (!placeSafely(ctx, t.x, t.y, tiles)) continue;
    placed++;
    const text = f.signs.length > 0 ? rng.pick(f.signs) : null;
    if (text) b.sign(t.x, t.y, text);
    // Wires from each pole, strung over the street beside it.
    if (f.tile === T.electricPole)
      for (const dx of [-2, -1, 1, 2]) {
        const xx = t.x + dx;
        const yy = t.y + (sags(dx) ? 1 : 0);
        if (b.inside(xx, yy) && yy < LAST_ROW && b.isFree(xx, yy) && ctx.street[b.i(xx, yy)])
          b.overlay(xx, yy, T.wires, false);
      }
  }
  if (ctx.d === "old-delhi" || ctx.d === "east-delhi" || ctx.d === "ghaziabad") {
    // A web of wires strung along the lanes, a few tiles at a time.
    for (let n = rng.int(5, 8); n > 0; n--) {
      const y = rng.int(1, LAST_ROW - 1);
      for (let x = rng.int(2, b.width - 8), run = rng.int(3, 6); run > 0; x++, run--)
        if (ctx.street[b.i(x, y)] && b.isFree(x, y)) b.overlay(x, y, T.wires, false);
    }
  }
}

/** Every other step on a pole's wires dips a row, so the wires sag. */
function sags(dx: number): boolean {
  return Math.abs(dx) === 2;
}

/** Sector and block signs where Noida's and Dwarka's roads cross. */
function sectorSigns(ctx: Ctx): void {
  const { b, rng, plan } = ctx;
  const letters = ["A", "B", "C", "D", "E", "F", "G", "H"];
  const sector = ctx.name.match(/\d+/)?.[0] ?? String(rng.int(11, 168));
  let n = 0;
  for (const a of plan.avenues)
    for (const s of plan.streets) {
      if (s.rows.length < 2) continue;
      const y = s.y;
      for (const x of [a.x - 1, a.x + a.w]) {
        if (!placeSafely(ctx, x, y, [T.sectorSign])) continue;
        const l = letters[n++ % letters.length] as string;
        b.sign(
          x,
          y,
          `Sector ${sector}, Block ${l}. ${l}-1 to ${l}-${rng.int(40, 90)}. Plot ${l}-${rng.int(1, 40)} kahan hai? Koi nahi jaanta.`,
        );
        break;
      }
    }
}

/** The metro viaduct along the widest street: a deck overhead, pillars on the median. */
function viaduct(ctx: Ctx, row?: number): void {
  const { b, rng, plan } = ctx;
  const s = [...plan.streets].sort((a, c) => c.rows.length - a.rows.length)[0];
  if (row === undefined && (!s || s.rows.length < 5)) return;
  const y = row ?? (s ? s.y + Math.floor(s.rows.length / 2) : 0);
  const phase = rng.int(0, 5);
  for (let x = 1; x < b.width - 1; x++) {
    if (!b.isFree(x, y)) continue;
    if ((x + phase) % 6 === 0 && placeSafely(ctx, x, y, [T.viaductPillar])) {
      b.sign(x, y, "Metro pillar No. 147. 'Ankit loves Priya' likha hai. Thookna mana hai. Haan, aap.");
      continue;
    }
    b.overlay(x, y, T.viaductDeck, false);
  }
}

/** Three autos in a row, waiting, and their signboard. */
function autoStand(ctx: Ctx, x: number, y: number): void {
  let n = 0;
  for (let k = 0; k < 3; k++) if (placeSafely(ctx, x + k * 2, y, [T.autoFront, T.autoBack])) n++;
  if (n > 0 && placeSafely(ctx, x + 6, y, [T.signboard])) ctx.b.sign(x + 6, y, ctx.rng.pick(AUTO_STAND));
}

const AUTO_STAND = [
  "Auto Stand. Meter? Kaunsa meter? Kahin bhi Rs 300.",
  "Auto/E-rickshaw Stand. 'Bhaiya chaloge?' 'Nahi.' 'Double denge.' 'Baitho.'",
];

// ---- The three kinds of place ----

/** A lot placed on purpose: `h` is the least band height it needs. */
type Special = { w: number; h?: number; at?: number; place: (x: number, band: Band) => void };

/** Is the street below this band the district's market street? */
function marketBand(ctx: Ctx, band: Band): boolean {
  const below = ctx.plan.streets.find((s) => s.y === band.bottom + 1);
  if (!below) return false;
  if (ctx.d === "old-delhi") return below.rows.length === 2;
  return (ctx.d === "ghaziabad" || ctx.d === "east-delhi") && below.rows.length >= 5;
}

/** Fills the slots: specials first, in the slots they were given, then the district's own lots. */
function fillSlots(ctx: Ctx, slots: Slot[], taken: Map<Slot, Special>): void {
  const { rng } = ctx;
  const fillRange = (slot: Slot, from: number, to: number) => {
    let x = from;
    while (x <= to) x += Math.max(1, lot(ctx, x, slot.band, to - x + 1, marketBand(ctx, slot.band)));
  };
  for (const slot of slots) {
    const sp = taken.get(slot);
    const room = slot.to - slot.from + 1;
    if (!sp || room < sp.w || slot.band.bottom - slot.band.top + 1 < (sp.h ?? 3)) {
      fillRange(slot, slot.from, slot.to);
      continue;
    }
    // Try a few spots for the special; if none is clear, the slot fills as usual.
    let at: number | null = sp.at ?? null;
    for (let tries = 0; tries < 8 && at === null; tries++) {
      const x = rng.int(slot.from, slot.to - sp.w + 1);
      if (fits(ctx, x, slot.band.top, sp.w, slot.band.bottom)) at = x;
    }
    if (at === null) {
      fillRange(slot, slot.from, slot.to);
      continue;
    }
    sp.place(at, slot.band);
    if (at > slot.from) fillRange(slot, slot.from, at - 1);
    if (at + sp.w <= slot.to) fillRange(slot, at + sp.w, slot.to);
  }
}

/** The nearest free street tile to `to`. */
function onStreet(ctx: Ctx, to: GridTile): GridTile {
  const { b } = ctx;
  for (let d = 0; d < b.width; d++)
    for (let dy = -d; dy <= d; dy++)
      for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        const x = Math.round(to.x) + dx;
        const y = Math.round(to.y) + dy;
        if (y < LAST_ROW && b.inside(x, y) && ctx.street[b.i(x, y)] && b.isFree(x, y)) return { x, y };
      }
  return to;
}

/** The district's extra flourishes that cut across blocks: roundabouts, diagonals. */
function carveExtras(ctx: Ctx, top: number): void {
  const { plan, rng } = ctx;
  if (ctx.d === "lutyens") {
    const big = plan.streets.find((s) => s.rows.length >= 5 && s.y - 3 >= top);
    const avenue = plan.avenues[0];
    if (big && avenue) {
      const cx = avenue.x + (avenue.w - 1) / 2;
      const cy = big.y + (big.rows.length - 1) / 2;
      roundabout(ctx, cx, cy);
      // Two radial avenues off the roundabout, up through the band above.
      const above = plan.bands.find((band) => band.bottom === big.y - 1);
      if (above && above.bottom - above.top >= 3) {
        diagonal(ctx, above, avenue.x - 4, -1, T.road);
        diagonal(ctx, above, avenue.x + avenue.w + 2, 1, T.road);
      }
    }
  }
  if (ctx.d === "east-delhi") {
    const band = plan.bands.find((x) => x.top > top + 2 && x.bottom - x.top >= 3);
    if (band) diagonal(ctx, band, rng.int(6, 30), rng.chance(0.5) ? 1 : -1, T.road);
  }
}

function setup(b: Builder, d: Ctx["d"], name: string, top: number, startWithStreet: boolean): Ctx {
  const look = LOOKS[d];
  const n = b.width * b.height;
  const ctx: Ctx = {
    b,
    rng: b.rng,
    d,
    look,
    name,
    street: new Array(n).fill(false),
    paved: new Array(n).fill(false),
    plan: planFor(d, b.rng, look, top, startWithStreet),
  };
  for (let y = top; y <= LAST_ROW; y++)
    for (let x = 1; x < b.width - 1; x++) b.ground[b.i(x, y)] = ctx.rng.pick(look.grass);
  paintStreets(ctx);
  carveExtras(ctx, top);
  return ctx;
}

/** Flourishes after the lots are in: furniture, signs, the viaduct, potholes. */
function finish(ctx: Ctx, viaductRow?: number): void {
  const { rng } = ctx;
  if (ctx.d === "gurugram") viaduct(ctx, viaductRow);
  if (ctx.d === "noida" || ctx.d === "greater-noida" || ctx.d === "dwarka") sectorSigns(ctx);
  furnish(ctx, rng.int(6, 10));
  potholes(ctx.b, ctx.d === "lutyens" || ctx.d === "gurugram" ? rng.int(0, 1) : rng.int(3, 7));
}

const HOME_SIGNS: Record<Ctx["d"], [string, string]> = {
  "old-delhi": [
    "Haveli No. 1847, Gali Paranthe Wali ke peeche. PG, upar wala kamra. Seedhiyan: 63.",
    "Haveli PG. Gate band 10 baje. Gate kaunsa? Jo khula ho.",
  ],
  lutyens: ["Barsati.", "Barsati."],
  "east-delhi": [
    "Shanti Kunj PG. 'IAS aspirants only.' Aspiring since 2017.",
    "Shanti Kunj PG. Wi-Fi: 'Laxmi Nagar Topper'. Password: 'padhai kar'.",
  ],
  dwarka: ["Your flat.", "Your flat."],
  gurugram: [
    "DLF Rental Studio. 'Fully furnished.' Furniture: 1 bed, 1 dream.",
    "Studio apartment. Maintenance Rs 9000. Lift: 'Under maintenance.'",
  ],
  noida: [
    "Plot A-12, builder floor, 2nd floor. Parking mein mat lagao, uncle ki gaadi hai.",
    "Kothi PG. Gate band 11 baje. Owner ka phone off 9 baje.",
  ],
  "greater-noida": [
    "Gaur Homes Tower 7, 14th floor. Possession mila! Paani? Next year.",
    "Tower 7. Society gym hai. Treadmill: 1. Uncle jo usko pakde hain: 1.",
  ],
  ghaziabad: [
    "Builder floor, 3rd floor (without lift). Rent badhaya? 'Market rate hai, beta.'",
    "Builder floor. Stilt parking. Stilts: 2. Gaadiyaan: 7.",
  ],
  faridabad: [
    "Sector house PG. Paas mein factory. Shor? 'White noise hai, beta.'",
    "Sector house. Kiraya kam, dhool zyaada.",
  ],
};

/** The Player's building, styled for the district. Returns its door. */
function homeBuilding(ctx: Ctx, x: number, band: Band): GridTile {
  const { b, rng, look } = ctx;
  const full = band.bottom - band.top + 1;
  const wall = ctx.d === "gurugram" ? T.mirrorGlass : rng.pick(look.walls);
  const roof = ctx.d === "gurugram" ? T.towerRoof : rng.pick(look.roofs);
  const s = b.building(x, band.bottom, 5, Math.min(full, Math.max(look.height[0], 4)), {
    roof,
    wall,
    wallRows: Math.min(2, full - 1),
  });
  const dx = x + 2;
  b.door(
    dx,
    band.bottom,
    ctx.d === "gurugram" ? T.glassDoor : look.door === T.shopDoor ? T.houseDoor : look.door,
    "home",
    "Your building",
  );
  for (let yy = s.y + s.roofRows; yy <= band.bottom; yy++)
    for (let xx = x; xx < x + 5; xx++)
      if (b.deco[b.i(xx, yy)] === EMPTY && rng.chance(0.8))
        b.overlay(xx, yy, look.windows.includes(T.jharokha) ? T.jharokha : T.window, true);
  if (s.roofRows > 0 && roof !== T.towerRoof) b.tank(s);
  const [a, c] = HOME_SIGNS[ctx.d];
  b.sign(dx - 1, band.bottom, a);
  b.sign(dx + 1, band.bottom, c);
  if (s.y > band.top) greenery(ctx, x, band.top, 5, s.y - band.top, 0.3);
  return { x: dx, y: band.bottom };
}

const CROWD_SPRITES = [NPC_SPRITES.aunty, NPC_SPRITES.student, NPC_SPRITES.officeGuy, NPC_SPRITES.officeWoman];

/** A residential Area in a district. Returns the spawn. */
export function districtResidential(b: Builder, d: Ctx["d"], name: string, isHome: boolean): GridTile {
  const ctx = setup(b, d, name, 1, false);
  const { rng } = ctx;
  const slots = slotsOf(ctx.plan);
  const taken = new Map<Slot, Special>();
  const home: { door: GridTile | null } = { door: null };
  const homeW = d === "lutyens" ? 9 : d === "dwarka" ? 12 : 5;
  if (isHome) {
    // The spot nearest the middle of the map that has room, over every slot.
    let best: { slot: Slot; x: number; w: number; score: number } | null = null;
    for (const slot of slots) {
      if (slot.band.bottom - slot.band.top < (d === "dwarka" ? 5 : 3)) continue;
      const w = d === "dwarka" ? slot.to - slot.from + 1 : homeW;
      if (slot.to - slot.from + 1 < w || w < homeW) continue;
      const cy = Math.abs((slot.band.top + slot.band.bottom) / 2 - 14) * 1.5;
      for (let x = slot.from; x + w - 1 <= slot.to; x++) {
        const score = Math.abs(x + w / 2 - 20) + cy;
        if ((!best || score < best.score) && fits(ctx, x, slot.band.top, w, slot.band.bottom))
          best = { slot, x, w, score };
      }
    }
    if (best) {
      const { w } = best;
      taken.set(best.slot, {
        w,
        at: best.x,
        place: (xx, band) => {
          home.door =
            d === "lutyens"
              ? bungalow(ctx, xx, band, w, true)
              : d === "dwarka"
                ? society(ctx, xx, band, w, true)
                : homeBuilding(ctx, xx, band);
        },
      });
    }
  }
  const free = rng.shuffle(slots.filter((s) => !taken.has(s) && s.to - s.from + 1 >= 4));
  const parkW = rng.int(6, 8);
  const specials: Special[] = [
    { w: 4, h: 4, place: (x, band) => kirana(b, x, band, `${rng.pick(SHOPKEEPERS[d])} General Store`) },
    { w: 3, place: (x, band) => chaiTapri(b, x, band, "residential.chaiwala") },
  ];
  if (d !== "old-delhi" && d !== "east-delhi" && d !== "ghaziabad" && d !== "dwarka")
    specials.push({ w: parkW, place: (x, band) => park(b, x, band, parkW) });
  // Noida has a park in every block.
  if (d === "noida" || d === "greater-noida")
    for (let n = 0; n < 3; n++) specials.push({ w: parkW, place: (x, band) => park(b, x, band, parkW) });
  specials.forEach((sp, n) => {
    const slot = free[n];
    if (slot) taken.set(slot, sp);
  });
  fillSlots(ctx, slots, taken);
  finish(ctx);
  const spawn = home.door ? doorFront({ tile: home.door }) : onStreet(ctx, { x: 20, y: 14 });
  const reach = reachableFrom(b, spawn);
  const crowd = ["residential.aunty", "residential.pg-roommate", "residential.aunty", "residential.pg-roommate"];
  for (const id of crowd.slice(0, rng.int(3, 4))) {
    const t = randomFree(b, reach, spawn);
    if (t) b.npc(t.x, t.y, id === "residential.aunty" ? NPC_SPRITES.aunty : rng.pick(CROWD_SPRITES), id, true);
  }
  return spawn;
}

const SHOPKEEPERS: Record<Ctx["d"], string[]> = {
  "old-delhi": ["Lala Ramprasad", "Chhotelal", "Haji Saheb"],
  lutyens: ["Khan Market", "Bahri Sons'", "Jor Bagh"],
  "east-delhi": ["Gupta", "Jain", "Aggarwal"],
  dwarka: ["Sahyog", "Apna Bazaar", "Sector 10"],
  gurugram: ["24x7", "Big Basket Express", "Yadav"],
  noida: ["Sector", "Sharma", "Tyagi"],
  "greater-noida": ["Gaur City", "Bhati", "Nagar"],
  ghaziabad: ["Tyagi", "Bansal", "Goel"],
  faridabad: ["Chaudhary", "Bhatia", "Malik"],
};

/** An office tower in the district's style, door to the office interior. */
function officeTower(ctx: Ctx, x: number, band: Band, w: number, label: string): void {
  const { b, rng } = ctx;
  const full = band.bottom - band.top + 1;
  const style: Record<Ctx["d"], { wall: number[]; roof: number; door: number; h: number }> = {
    "old-delhi": { wall: [T.haveliWall, T.haveliWallRed], roof: T.haveliRoof, door: T.archDoor, h: full },
    lutyens: { wall: [T.colonnade], roof: T.roofTerrace, door: T.glassDoor, h: full },
    "east-delhi": { wall: [T.concreteWall], roof: T.roofTerrace, door: T.glassDoor, h: full },
    dwarka: { wall: [T.apartmentWall, T.glass], roof: T.towerRoof, door: T.glassDoor, h: full },
    gurugram: { wall: [T.mirrorGlass, T.glassTeal], roof: T.towerRoof, door: T.glassDoor, h: full },
    noida: { wall: [T.glassTeal, T.glass], roof: T.towerRoof, door: T.glassDoor, h: full },
    "greater-noida": { wall: [T.glass, T.glassTeal], roof: T.towerRoof, door: T.glassDoor, h: full },
    ghaziabad: { wall: [T.shedWall], roof: T.shedRoof, door: T.factoryGate, h: Math.min(full, 5) },
    faridabad: { wall: [T.shedWall], roof: T.shedRoof, door: T.factoryGate, h: Math.min(full, 5) },
  };
  const st = style[ctx.d];
  const s = b.building(x, band.bottom, w, st.h, {
    roof: st.roof,
    wall: rng.pick(st.wall),
    wallRows: Math.min(3, st.h - 1),
  });
  const doorX = x + Math.floor(w / 2);
  b.door(doorX, band.bottom, st.door, "interior", label);
  b.sign(doorX - 1, band.bottom, `${label}. ${rng.pick(TOWER_SIGNS[ctx.d])}`);
  if (st.roof === T.shedRoof) b.overlay(rng.int(x, x + w - 1), s.y, T.chimney, true);
  else if (st.roof !== T.haveliRoof) b.tank(s);
  if (s.y > band.top) greenery(ctx, x, band.top, w, s.y - band.top, 0.3);
}

const TOWER_SIGNS: Record<Ctx["d"], string[]> = {
  "old-delhi": ["Office upar hai. Seedhiyan tedhi hain. Lift? 1952 se 'aa rahi hai'."],
  lutyens: ["Colonnade ke andar. Rent per sq ft: aapki saal bhar ki salary."],
  "east-delhi": ["Sarkari building. 'Lunch ke baad aana.' Lunch: 1 se 4."],
  dwarka: ["Visitors: register, ID, selfie, aur guard ki 'aap kaun?'."],
  gurugram: ["Visitors: ID card, selfie, aadhaar, khoon ka sample.", "Lift to 22nd floor: 4 minute. Bathroom tak: 6."],
  noida: ["IT Park Tower. Badge lagao. Badge bhool gaye? Ghar jao."],
  "greater-noida": ["Knowledge Park campus. Bus stop 2 km. Auto? Kismat."],
  ghaziabad: ["Factory office. 'Salary 7 tareekh ko.' Kaunse mahine ki? Mat poochho."],
  faridabad: ["Factory office. Safety shoes compulsory. Chai bhi compulsory."],
};

/** An office hub in a district. `tenants` name the first towers. Returns the spawn. */
export function districtOffice(b: Builder, d: Ctx["d"], name: string, tenants: string[]): GridTile {
  const ctx = setup(b, d, name, 1, false);
  const { rng } = ctx;
  const slots = slotsOf(ctx.plan);
  const letters = rng.shuffle(["A", "B", "C", "D", "5", "9B", "10", "Infinity", "Epitome", "Ambition"]);
  let towerN = 0;
  let tenantN = 0;
  const nextLabel = () =>
    tenantN < tenants.length ? (tenants[tenantN++] as string) : `${name} Tower ${letters[towerN++ % letters.length]}`;
  // The biggest slots get towers; at least one more than there are tenants.
  const bySize = [...slots]
    .filter((s) => s.band.bottom - s.band.top >= 2)
    .sort((p, q) => (q.to - q.from) * (q.band.bottom - q.band.top) - (p.to - p.from) * (p.band.bottom - p.band.top));
  const want = Math.max(4, tenants.length + 2);
  const taken = new Map<Slot, Special>();
  let towers = 0;
  for (const slot of bySize) {
    if (towers >= want) break;
    const room = slot.to - slot.from + 1;
    if (room < 5) continue;
    const w = Math.min(room, rng.int(6, 9));
    towers++;
    taken.set(slot, { w, place: (x, band) => officeTower(ctx, x, band, w, nextLabel()) });
  }
  const rest = rng.shuffle(slots.filter((s) => !taken.has(s) && s.to - s.from + 1 >= 4));
  const extras: Special[] = [
    { w: 3, place: (x, band) => chaiTapri(b, x, band, "residential.chaiwala") },
    { w: 4, h: 4, place: (x, band) => kirana(b, x, band, `${rng.pick(SHOPKEEPERS[d])} Xerox and General Store`) },
  ];
  extras.forEach((sp, n) => {
    const slot = rest[n];
    if (slot) taken.set(slot, sp);
  });
  fillSlots(ctx, slots, taken);
  // A tower that found no clear spot still needs to exist: put towers in any slot left with room.
  if (b.doors.filter((x) => x.target === "interior").length < 2) {
    for (const slot of bySize) {
      for (let x = slot.from; x + 4 <= slot.to; x++) {
        if (b.doors.filter((dd) => dd.target === "interior").length >= 2) break;
        if (fits(ctx, x, slot.band.top, 5, slot.band.bottom)) officeTower(ctx, x, slot.band, 5, nextLabel());
      }
    }
  }
  finish(ctx);
  // Autos waiting on the first wide street.
  const wide = ctx.plan.streets.find((s) => s.rows.length >= 2);
  if (wide) autoStand(ctx, rng.int(3, 28), wide.y + wide.rows.length - 1);
  const spawn = onStreet(ctx, { x: 20, y: 14 });
  const reach = reachableFrom(b, spawn);
  const firstDoor = b.doors.find((x) => x.target === "interior");
  if (firstDoor) {
    const g = { x: firstDoor.tile.x + 1, y: firstDoor.tile.y + 1 };
    if (b.isFree(g.x, g.y) && reach.has(b.i(g.x, g.y)))
      b.npc(g.x, g.y, NPC_SPRITES.guard, "office.security-guard", false);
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

/** Station entrances, by district: the DMRC look is the same, its setting is not. */
const STATION_SIGNS: Record<Ctx["d"], string> = {
  "old-delhi": "Gate 1 se Chandni Chowk, Gate 2 se bhi. Gate 3 se? Pichhli sadi mein.",
  lutyens: "Yellow Line. 'Mind the gap.' Gap between salary and rent? Wahan mind nahi karte.",
  "east-delhi": "Blue Line. Rush hour: 24 ghante. Seat? Sapne mein.",
  dwarka: "Blue Line, last stop types. 'Dwarka Sector 21 jaane wali.' Sab wahin ja rahe hain.",
  gurugram: "Elevated station. Escalator 'under maintenance' since launch.",
  noida: "Blue Line. Sector 18 utro shopping ke liye, Sector 62 utro rona ke liye.",
  "greater-noida": "Aqua Line. Khaali train. Itni khaali ki dar lagta hai.",
  ghaziabad: "Red Line. 'Vaishali, akhri station.' Kuch logon ke liye, akhri umeed.",
  faridabad: "Violet Line. 'Escorts Mujesar' - haan, yeh asli naam hai.",
};

/** A metro station in a district: the station and plaza on top, the district's streets below. */
export function districtStation(b: Builder, d: Ctx["d"], name: string): GridTile {
  const { rng } = b;
  const look = LOOKS[d];
  const w = rng.int(6, 8) * 2;
  const x0 = 20 - w / 2;
  const wallBottom = 9;
  for (let y = 1; y <= 17; y++) for (let x = 1; x < b.width - 1; x++) b.ground[b.i(x, y)] = rng.pick(look.grass);
  b.building(x0, wallBottom, w, wallBottom - 1, {
    roof: T.stationRoof,
    wall: T.stationWall,
    wallRows: 3,
    walls: [T.stationWall, d === "gurugram" ? T.mirrorGlass : T.glass, T.stationWall],
  });
  const label = `${name} metro station`;
  for (const dx of [19, 20]) b.door(dx, wallBottom, T.glassDoor, "station", label);
  b.overlay(x0 + 1, wallBottom - 2, T.metroSign, true);
  b.overlay(x0 + w - 2, wallBottom - 2, T.metroSign, true);
  b.sign(18, wallBottom, `${label}. ${STATION_SIGNS[d]}`);
  b.sign(21, wallBottom, `${label}. Gate 2 band hai. Gate 2 hamesha band hai.`);
  // The streets below come first, so the station's surroundings can borrow the district's lots.
  const ctx = setup(b, d, name, 18, true);
  // Either side of the station: a shop, a chai stall, and the district's buildings.
  const side: Band = { top: 1, bottom: wallBottom };
  kirana(b, 2, side, `${rng.pick(SHOPKEEPERS[d])} General Store`);
  chaiTapri(b, b.width - 5, side, "residential.chaiwala");
  for (const [from, to] of [
    [6, x0 - 2],
    [x0 + w + 1, b.width - 6],
  ] as const) {
    let x = from;
    while (x <= to) x += Math.max(1, lot(ctx, x, side, to - x + 1, false));
  }
  greenery(ctx, x0 - 1, 1, 1, wallBottom, 0.5);
  greenery(ctx, x0 + w, 1, 1, wallBottom, 0.5);
  greenery(ctx, 1, 1, 1, wallBottom, 0.5);
  greenery(ctx, b.width - 6, 1, 1, wallBottom, 0.5);
  // The plaza.
  for (let y = 10; y <= 17; y++) for (let x = 1; x < b.width - 1; x++) b.ground[b.i(x, y)] = look.plaza;
  for (const y of [12, 15])
    for (let x = rng.int(2, 4); x < b.width - 2; x += rng.int(5, 7)) {
      if (x >= 17 && x <= 22) continue;
      if (b.isFree(x, y)) b.overlay(x, y, rng.pick(look.trees), true);
    }
  for (let n = 0; n < 3; n++) {
    const x = rng.int(3, b.width - 4);
    if ((x < 17 || x > 22) && b.isFree(x, 16)) b.overlay(x, 16, T.bench, true);
  }
  const slots = slotsOf(ctx.plan);
  fillSlots(ctx, slots, new Map());
  finish(ctx, 13);
  const first = ctx.plan.streets[0];
  if (first && first.rows.length >= 2)
    autoStand(ctx, rng.chance(0.5) ? rng.int(2, 10) : rng.int(24, 31), first.y + first.rows.length - 1);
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
    if (t) b.npc(t.x, t.y, rng.pick(CROWD_SPRITES), "station.commuter", true);
  }
  return spawn;
}

/** The layout for a place in a district other than the default Delhi colony. */
export function districtLayout(
  b: Builder,
  theme: Theme,
  d: Ctx["d"],
  name: string,
  opts: { isHome: boolean; tenants: string[] },
): GridTile {
  if (theme === "residential") return districtResidential(b, d, name, opts.isHome);
  if (theme === "office") return districtOffice(b, d, name, opts.tenants);
  return districtStation(b, d, name);
}

/**
 * Repaints a market strip (rows from `fromRow` down) in a district's colours: its shops'
 * walls and roofs, its grass and its trees. Shapes, doors and signs stay as they are.
 */
export function restyleMarket(b: Builder, d: District, fromRow: number, rng: Rng): void {
  if (d === "south-delhi") return;
  const look = LOOKS[d];
  const plain = new Set<number>([...HOUSE_WALLS, T.roofRed, T.roofTerrace, T.roofGreen]);
  for (const s of b.buildings) {
    if (s.y < fromRow) continue;
    const wall = rng.pick(look.walls);
    const roof = rng.pick(look.roofs);
    for (let y = s.y; y < s.y + s.h; y++)
      for (let x = s.x; x < s.x + s.w; x++) {
        const k = b.i(x, y);
        if (plain.has(b.build[k] as number)) b.build[k] = y < s.y + s.roofRows ? roof : wall;
      }
  }
  const grasses = new Set<number>(GRASSES);
  for (let y = fromRow; y < b.height - 1; y++)
    for (let x = 1; x < b.width - 1; x++) {
      const k = b.i(x, y);
      if (grasses.has(b.ground[k] as number)) b.ground[k] = rng.pick(look.grass);
      if (b.deco[k] === T.tree) b.deco[k] = rng.pick(look.trees);
    }
}
