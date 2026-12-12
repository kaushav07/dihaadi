import type { Landmark } from "../schema/world";
import { Builder, EMPTY, type GridTile, randomFreeIn, reachableFrom } from "./neighbourhood";
import { npcCharacter } from "./npc-lines";
import { type Rng, seededRng } from "./random";
import { NPC_SPRITES, T } from "./tiles";
import { exitGate, finish, ZONE_WIDTH, type ZoneLabel, type ZoneMap } from "./zone-map";

/**
 * A landmark's grounds, generated from its category and terrain: a fort's ramparts and ruins,
 * a tomb's charbagh, a lake with a jogging track and boats, a park, a Pokemon-route forest with
 * tall grass and animals, a temple courtyard, a ghat, Signature Bridge, India Gate's lawns.
 * Pure and seeded by the landmark's id. Wild places are bigger and wind more.
 */

export type Layout = "wild" | "lake" | "garden" | "monument" | "fort" | "shrine" | "ghat" | "bridge" | "boulevard";

export function layoutOf(l: Landmark): Layout {
  if (l.id === "india-gate" || l.id === "kartavya-path") return "boulevard";
  switch (l.category) {
    case "bridge":
      return "bridge";
    case "ghat":
      return "ghat";
    case "fort":
      return "fort";
    case "lake":
      return "lake";
    case "forest":
    case "ridge":
    case "wildlife":
    case "zoo":
      return "wild";
    case "temple":
    case "gurudwara":
    case "mosque":
    case "dargah":
    case "church":
      return "shrine";
    case "tomb":
    case "monument":
      return "monument";
    default:
      return "garden";
  }
}

/** Map size by layout; wild places are bigger. */
function sizeOf(layout: Layout, wild: boolean): { w: number; h: number } {
  if (layout === "wild") return { w: 52, h: 44 };
  if (wild) return { w: 50, h: 40 };
  if (layout === "boulevard") return { w: ZONE_WIDTH, h: 38 };
  if (layout === "fort") return { w: 44, h: 34 };
  return { w: ZONE_WIDTH, h: 32 };
}

const PEOPLE = [
  NPC_SPRITES.aunty,
  NPC_SPRITES.uncle,
  NPC_SPRITES.student,
  NPC_SPRITES.officeGuy,
  NPC_SPRITES.officeWoman,
];
const GUIDE_TAILS = [
  "Haan ji, isi taraf. Seedha jao, phir thoda aur seedha.",
  "Wahan photo sabse achhi aati hai. Mere saath aur achhi.",
  "History 500 saal purani, ticket 40 rupaye ki. Deal hai.",
  "Main dikhata hoon. Sirf 200 rupaye, kahani free.",
];

/** A map being laid out, with what every layout shares. */
class Site {
  readonly labels: ZoneLabel[] = [];
  spawn: GridTile = { x: 0, y: 0 };
  readonly cx: number;

  constructor(
    readonly b: Builder,
    readonly rng: Rng,
    readonly l: Landmark,
  ) {
    this.cx = Math.floor(b.width / 2);
  }

  get w(): number {
    return this.b.width;
  }
  get h(): number {
    return this.b.height;
  }

  /** The edge all round, in this place's own wall (ramparts, hedge, trees...). */
  edge(tile: number): void {
    const { b } = this;
    for (let x = 0; x < b.width; x++) {
      b.solid(x, 0, tile);
      b.solid(x, b.height - 1, tile);
    }
    for (let y = 0; y < b.height; y++) {
      b.solid(0, y, tile);
      b.solid(b.width - 1, y, tile);
    }
  }

  /** Makes a tile open ground, clearing whatever was on it. */
  carve(x: number, y: number, ground: number): void {
    const { b } = this;
    if (!b.inside(x, y)) return;
    const k = b.i(x, y);
    b.build[k] = EMPTY;
    b.deco[k] = EMPTY;
    b.collide[k] = false;
    b.ground[k] = ground;
  }

  rect(x: number, y: number, w: number, h: number, ground: number): void {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.carve(xx, yy, ground);
  }

  /** Solid ground the Player cannot walk on: water, a channel. Overlays on it stay. */
  water(x: number, y: number, tile: number = T.lakeWater): void {
    const { b } = this;
    if (!b.inside(x, y)) return;
    const k = b.i(x, y);
    b.ground[k] = tile;
    b.build[k] = EMPTY;
    b.collide[k] = true;
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, fn: (x: number, y: number) => void): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1) fn(x, y);
      }
  }

  /** A winding trail from one tile to another, `width` tiles wide, never leaving the map. */
  trail(from: GridTile, to: GridTile, ground: number, width: number, wiggle = 0.35): void {
    const { rng } = this;
    const clampX = (x: number) => Math.min(this.w - 1 - width, Math.max(1, x));
    const clampY = (y: number) => Math.min(this.h - 1 - width, Math.max(1, y));
    let x = clampX(from.x);
    let y = clampY(from.y);
    const tx = clampX(to.x);
    const ty = clampY(to.y);
    for (let guard = 0; guard < 2000 && (x !== tx || y !== ty); guard++) {
      this.rect(x, y, width, width, ground);
      const ax = Math.abs(tx - x);
      const ay = Math.abs(ty - y);
      // Mostly toward the goal, now and then a sideways jink.
      if (rng.chance(wiggle) && ax + ay > 3) {
        if (rng.chance(0.5)) x = clampX(x + (rng.chance(0.5) ? 1 : -1));
        else y = clampY(y + (rng.chance(0.5) ? 1 : -1));
      } else if (ax > 0 && (ay === 0 || rng.chance(ax / (ax + ay)))) x += Math.sign(tx - x);
      else y += Math.sign(ty - y);
    }
    this.rect(x, y, width, width, ground);
  }

  /** True when a blocker here leaves every walkable neighbour joined: all eight round it are open. */
  private looseSpot(x: number, y: number): boolean {
    const { b } = this;
    if (!b.isFree(x, y)) return false;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        if (!b.inside(x + dx, y + dy) || b.collide[b.i(x + dx, y + dy)]) return false;
      }
    return true;
  }

  /** Scatters blocking props over open ground of the given kinds, never closing a way through. */
  scatter(tiles: number[], density: number, on: number[], area = { x: 1, y: 1, w: this.w - 2, h: this.h - 2 }): void {
    const { b, rng } = this;
    for (let y = area.y; y < area.y + area.h; y++)
      for (let x = area.x; x < area.x + area.w; x++) {
        if (!on.includes(b.groundAt(x, y)) || !rng.chance(density) || !this.looseSpot(x, y)) continue;
        b.overlay(x, y, rng.pick(tiles), true);
      }
  }

  /** One blocking prop at (x, y) if it does not cut anyone off. */
  prop(x: number, y: number, tile: number): boolean {
    const { b } = this;
    if (!b.isFree(x, y)) return false;
    if (!this.keepsReach(x, y)) return false;
    b.overlay(x, y, tile, true);
    return true;
  }

  /** Whether blocking (x, y) keeps everything reachable from the spawn reachable. */
  private keepsReach(x: number, y: number): boolean {
    const { b } = this;
    const k = b.i(x, y);
    const before = reachableFrom(b, this.spawn);
    if (!before.has(k)) return true;
    b.collide[k] = true;
    const after = reachableFrom(b, this.spawn).size;
    b.collide[k] = false;
    return after === before.size - 1;
  }

  /** Someone who stays put, as near `at` as there is room without blocking a way through. */
  stand(at: GridTile, sprite: number, lineSetId: string, lines?: { name: string; lines: string[] }): void {
    const { b } = this;
    const reach = reachableFrom(b, this.spawn);
    for (let d = 0; d < 8; d++)
      for (let dy = -d; dy <= d; dy++)
        for (let dx = -d; dx <= d; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
          const x = at.x + dx;
          const y = at.y + dy;
          if (!b.inside(x, y) || !b.isFree(x, y) || !reach.has(b.i(x, y))) continue;
          if (Math.abs(x - this.spawn.x) + Math.abs(y - this.spawn.y) < 2) continue;
          if (!this.keepsReach(x, y)) continue;
          b.npc(x, y, sprite, lineSetId, false);
          if (lines) Object.assign(b.npcs[b.npcs.length - 1] as object, lines);
          return;
        }
  }

  /** People (or animals) wandering anywhere reachable, or within rows `minY`-`maxY`. */
  crowd(n: number, pick: () => [string, number], minY = 1, maxY = this.h - 2): void {
    const { b } = this;
    const reach = reachableFrom(b, this.spawn);
    for (let k = 0; k < n; k++) {
      const t = randomFreeIn(b, reach, this.spawn, minY, maxY);
      if (!t) continue;
      const [id, sprite] = pick();
      b.npc(t.x, t.y, sprite, id, true);
    }
  }

  visitors(n: number): void {
    const { rng } = this;
    this.crowd(n, () => {
      const r = rng.next();
      if (r < 0.2) return ["zone.tourist", NPC_SPRITES.tourist];
      if (r < 0.35) return ["zone.kid", NPC_SPRITES.kid];
      if (r < 0.55) return ["zone.family", rng.pick(PEOPLE)];
      if (r < 0.7) return ["zone.jogger", NPC_SPRITES.jogger];
      return ["zone.shopper", rng.pick(PEOPLE)];
    });
  }

  animals(n: number, kinds: [string, number][]): void {
    this.crowd(n, () => this.rng.pick(kinds));
  }

  /** A guide who talks about this place's own features. */
  guide(at: GridTile): void {
    const lines = this.l.features.slice(0, 4).map((f) => `${f}? ${this.rng.pick(GUIDE_TAILS)}`);
    this.stand(at, NPC_SPRITES.uncle, "zone.guide", {
      name: "Guide",
      lines: [...lines, ...this.rng.shuffle(GUIDE_TAILS).slice(0, 1)],
    });
  }

  /** Signboards for the place's features, on open path tiles, plus one at the gate. */
  signs(paths: number[]): void {
    const { b, rng, l } = this;
    const cx = this.cx;
    const intro = `${l.name}. ${l.terrain.charAt(0).toUpperCase()}${l.terrain.slice(1)}.`;
    for (const x of [cx - 2, cx + 2]) if (this.prop(x, 2, T.signboard)) b.sign(x, 2, intro);
    const reach = reachableFrom(b, this.spawn);
    for (const feature of l.features) {
      for (let tries = 0; tries < 60; tries++) {
        const x = rng.int(2, this.w - 3);
        const y = rng.int(4, this.h - 3);
        if (!reach.has(b.i(x, y)) || !paths.includes(b.groundAt(x, y))) continue;
        if (!this.prop(x, y, T.signboard)) continue;
        b.sign(x, y, `${feature}. ${l.name}.`);
        break;
      }
    }
  }

  /** A named building: walls and roof, a dark arch or two in its face, its name painted on. */
  monument(
    x: number,
    bottom: number,
    w: number,
    h: number,
    style: { roof: number; wall: number; wallRows: number },
    label: string | null,
  ): void {
    const { b } = this;
    const building = b.building(x, bottom, w, h, style);
    const mid = x + Math.floor(w / 2);
    b.overlay(mid, bottom, T.archway, true);
    if (w >= 6) {
      b.overlay(x + 1, bottom, T.archway, true);
      b.overlay(x + w - 2, bottom, T.archway, true);
    }
    for (let xx = x; xx < x + w; xx++) b.sign(xx, bottom, `${label ?? this.l.name}. ${this.l.terrain}.`);
    if (label) this.labels.push({ x, y: building.y + building.roofRows, w, text: label });
  }

  /** The ground the grounds are laid on. */
  fill(ground: number[]): void {
    const { b, rng } = this;
    for (let y = 1; y < this.h - 1; y++) for (let x = 1; x < this.w - 1; x++) b.ground[b.i(x, y)] = rng.pick(ground);
  }
}

const has = (l: Landmark, re: RegExp) => re.test(`${l.terrain} ${l.features.join(" ")}`.toLowerCase());

// ---- Layouts ----

/** Pokemon-route wilds: a wall of trees, clearings of tall grass joined by winding dirt trails. */
function wild(s: Site): void {
  const { b, rng, l, cx } = s;
  s.edge(T.denseTrees);
  for (let y = 1; y < s.h - 1; y++) for (let x = 1; x < s.w - 1; x++) b.solid(x, y, T.denseTrees);
  s.rect(cx - 2, 1, 5, 4, T.dirtTrail);
  // Clearings on a rough grid, visited in a snake so the trail winds through them all.
  const clearings: GridTile[] = [];
  const cols = 3;
  const rows = 3;
  for (let r = 0; r < rows; r++)
    for (let c0 = 0; c0 < cols; c0++) {
      const c = r % 2 ? cols - 1 - c0 : c0;
      const cellW = (s.w - 8) / cols;
      const cellH = (s.h - 8) / rows;
      clearings.push({
        x: Math.round(4 + cellW * c + rng.int(2, Math.max(2, Math.floor(cellW) - 3))),
        y: Math.round(7 + cellH * r + rng.int(1, Math.max(1, Math.floor(cellH) - 3))),
      });
    }
  // Narrow trails first, then the clearings of tall grass over their ends.
  let at: GridTile = { x: cx, y: 3 };
  for (const c of clearings) {
    s.trail(at, c, T.dirtTrail, 1, 0.3);
    at = c;
  }
  // A shortcut or two, so it is a network and not one long corridor.
  for (let n = 0; n < 2; n++) s.trail(rng.pick(clearings), rng.pick(clearings), T.dirtTrail, 1, 0.4);
  const grassy = [T.tallGrass, T.tallGrass, T.tallGrass, T.grass, T.grassTufts];
  for (const c of clearings)
    s.ellipse(c.x, c.y, rng.int(3, 5), rng.int(2, 3), (x, y) => s.carve(x, y, rng.pick(grassy)));
  s.spawn = exitGate(b, "Exit");

  // Ponds in a few clearings (off to one side of the trail), ledges in others, then rocks and bushes.
  const water = has(l, /pond|lake|wetland|water|marsh|pit|jheel|river|floodplain/);
  for (const c of rng.shuffle(clearings).slice(0, water ? 4 : 1)) {
    s.ellipse(c.x + rng.pick([-2.5, 2.5]), c.y + 0.5, 2, 1.3, (x, y) => {
      if (b.isFree(x, y) && b.groundAt(x, y) !== T.dirtTrail && s.prop(x, y, T.reeds)) {
        b.deco[b.i(x, y)] = EMPTY;
        s.water(x, y);
      }
    });
  }
  for (const c of rng.shuffle(clearings).slice(0, 3)) {
    for (let x = c.x - 3; x <= c.x + 3; x++) if (b.groundAt(x, c.y - 2) !== T.dirtTrail) s.prop(x, c.y - 2, T.ledge);
  }
  s.scatter([T.rock, T.bush, T.tree, T.bush], 0.12, [T.tallGrass, T.grass, T.grassTufts]);
  if (has(l, /ruin|tomb|monument|stupa|tower|mine|1857/))
    s.scatter([T.ruinPillar, T.rock], 0.05, [T.tallGrass, T.grass, T.grassTufts]);
  s.signs([T.dirtTrail]);

  s.stand({ x: cx + 2, y: 4 }, NPC_SPRITES.guard, "zone.ranger");
  const kinds: [string, number][] = [["zone.peacock", NPC_SPRITES.peacock]];
  if (l.category !== "wildlife" || has(l, /monkey/)) kinds.push(["zone.monkey", NPC_SPRITES.monkey]);
  if (has(l, /nilgai|scrub|aravalli|ridge/)) kinds.push(["zone.nilgai", NPC_SPRITES.nilgai]);
  if (has(l, /deer|zoo|rhino|tiger/)) kinds.push(["zone.deer", NPC_SPRITES.deer]);
  if (water) kinds.push(["zone.duck", NPC_SPRITES.duck]);
  s.animals(rng.int(9, 12), kinds);
  s.crowd(rng.int(3, 5), () =>
    rng.pick<[string, number]>([
      ["zone.birdwatcher", NPC_SPRITES.officeGuy],
      ["zone.jogger", NPC_SPRITES.jogger],
      ["zone.tourist", NPC_SPRITES.tourist],
    ]),
  );
}

/** A lake to walk round: a jogging track, a jetty with boats, lawns and trees. */
function lake(s: Site): void {
  const { b, rng, l, cx } = s;
  s.edge(l.wild ? T.denseTrees : T.boundaryWall);
  s.fill(l.wild ? [T.grass, T.tallGrass, T.grassTufts] : [T.grass, T.grass, T.grassTufts]);
  const cy = Math.floor(s.h / 2) + 2;
  const rx = Math.floor(s.w / 2) - 7;
  const ry = Math.floor(s.h / 2) - 7;
  s.ellipse(cx, cy, rx + 2.6, ry + 2.6, (x, y) => s.carve(x, y, T.dirtTrail));
  s.ellipse(cx, cy, rx + 0.6, ry + 0.6, (x, y) => s.carve(x, y, T.grass));
  s.ellipse(cx, cy, rx, ry, (x, y) => s.water(x, y));
  s.trail({ x: cx, y: 1 }, { x: cx, y: cy - ry - 2 }, T.gravelPath, 2, 0);
  s.spawn = exitGate(b, "Exit");
  // A jetty into the water with boats tied up beside it.
  const jx = cx + rng.int(3, 6);
  const top = cy - ry;
  for (let y = top - 1; y < top + 3; y++) s.carve(jx, y, T.jetty);
  for (const [dx, dy] of [
    [-1, 1],
    [1, 1],
    [-1, 2],
    [1, 2],
    [1, 3],
  ] as const)
    if (b.groundAt(jx + dx, top + dy) === T.lakeWater) b.overlay(jx + dx, top + dy, T.boat, true);
  // Reeds along the water's edge, a little island.
  s.ellipse(cx, cy, rx, ry, (x, y) => {
    const edge = [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ].some(([dx, dy]) => b.groundAt(x + (dx as number), y + (dy as number)) !== T.lakeWater);
    if (edge && b.deco[b.i(x, y)] === EMPTY && rng.chance(0.3)) b.overlay(x, y, T.reeds, true);
  });
  s.ellipse(cx - Math.floor(rx / 2), cy + 1, 1.5, 1, (x, y) => {
    b.ground[b.i(x, y)] = T.grass;
    b.overlay(x, y, T.tree, true);
  });
  s.scatter([T.tree, T.tree, T.bush], 0.14, [T.grass, T.grassTufts, T.tallGrass]);
  s.scatter([T.bench], 0.05, [T.grass]);
  s.signs([T.dirtTrail, T.gravelPath]);

  s.stand({ x: jx - 1, y: top - 2 }, NPC_SPRITES.uncle, "zone.boatman");
  if (!l.wild) s.stand({ x: cx - 4, y: 4 }, NPC_SPRITES.hawker, "zone.chaat");
  s.animals(rng.int(4, 6), [
    ["zone.duck", NPC_SPRITES.duck],
    ["zone.duck", NPC_SPRITES.duck],
    ["zone.peacock", NPC_SPRITES.peacock],
  ]);
  if (l.wild) s.animals(2, [["zone.nilgai", NPC_SPRITES.nilgai]]);
  s.visitors(rng.int(7, 9));
  s.crowd(l.wild ? 2 : 1, () => ["zone.birdwatcher", NPC_SPRITES.officeGuy]);
}

/** A park or garden: lawns, a path grid with a ring, a fountain, flower beds, picnics. */
function garden(s: Site): void {
  const { b, rng, l, cx } = s;
  s.edge(T.hedge);
  s.fill([T.lawn, T.lawn, T.grass]);
  const cy = Math.floor(s.h / 2);
  s.rect(cx - 1, 1, 2, s.h - 2, T.gravelPath);
  s.rect(1, cy, s.w - 2, 2, T.gravelPath);
  for (const y of [3, s.h - 4]) s.rect(3, y, s.w - 6, 1, T.gravelPath);
  for (const x of [3, s.w - 4]) s.rect(x, 3, 1, s.h - 6, T.gravelPath);
  s.rect(cx - 3, cy - 2, 6, 6, T.sandstoneFloor);
  s.spawn = exitGate(b, "Exit");
  b.overlay(cx - 1, cy, T.fountain, true);
  // Flower beds, and small tombs where the garden has them (Lodhi, Sunder Nursery).
  const quads = [
    { x: 5, y: 5, w: cx - 8, h: cy - 7 },
    { x: cx + 3, y: 5, w: s.w - cx - 8, h: cy - 7 },
    { x: 5, y: cy + 3, w: cx - 8, h: s.h - cy - 8 },
    { x: cx + 3, y: cy + 3, w: s.w - cx - 8, h: s.h - cy - 8 },
  ];
  const tombs = has(l, /tomb|gumbad|burj|mughal|lodi|heritage|statue|wonder|museum|palace/);
  rng.shuffle(quads).forEach((q, n) => {
    if (n < 2 && tombs && q.w >= 7 && q.h >= 6) {
      const w = Math.min(6, q.w - 2);
      const museum = l.category === "museum" || has(l, /museum|palace/);
      const label = n === 0 ? (museum ? l.name : (l.features[0] ?? l.name)) : null;
      s.monument(
        q.x + 1,
        q.y + q.h - 2,
        w,
        Math.min(5, q.h - 2),
        {
          roof: museum ? T.roofRed : T.dome,
          wall: T.sandstoneWall,
          wallRows: 2,
        },
        label,
      );
      return;
    }
    s.rect(q.x + 1, q.y + 1, Math.max(1, q.w - 2), Math.max(1, q.h - 2), T.flowers);
  });
  s.scatter([T.tree, T.tree, T.bush], 0.16, [T.lawn, T.grass]);
  s.scatter([T.bench], 0.05, [T.lawn, T.grass]);
  if (has(l, /statue|wonder|sculpture|elephant/)) s.scatter([T.statue], 0.04, [T.lawn, T.grass]);
  s.signs([T.gravelPath]);

  s.stand({ x: cx + 2, y: 3 }, NPC_SPRITES.guard, "zone.guard");
  s.stand({ x: 6, y: cy - 1 }, NPC_SPRITES.uncle, "zone.mali");
  if (s.prop(cx + 3, cy + 3, T.iceCreamCart)) s.stand({ x: cx + 4, y: cy + 3 }, NPC_SPRITES.hawker, "zone.ice-cream");
  // Picnic mats with a family on each.
  for (let n = 0; n < 3; n++) {
    const q = rng.pick(quads);
    const x = rng.int(q.x, q.x + Math.max(0, q.w - 2));
    const y = rng.int(q.y, q.y + Math.max(0, q.h - 2));
    if (!b.isFree(x, y) || !b.isFree(x + 1, y)) continue;
    b.ground[b.i(x, y)] = T.picnicMat;
    b.ground[b.i(x + 1, y)] = T.picnicMat;
    s.stand({ x, y }, rng.pick(PEOPLE), "zone.family");
  }
  s.visitors(rng.int(9, 12));
  s.animals(rng.int(2, 3), [
    ["zone.peacock", NPC_SPRITES.peacock],
    ["zone.dog", NPC_SPRITES.dog],
  ]);
  if (has(l, /deer/)) s.animals(4, [["zone.deer", NPC_SPRITES.deer]]);
  if (has(l, /duck|pond|lake/)) s.animals(3, [["zone.duck", NPC_SPRITES.duck]]);
}

/** A tomb or monument in a charbagh: four lawns split by paths with water channels, the monument in the middle. */
function monumentLayout(s: Site): void {
  const { b, rng, l, cx } = s;
  s.edge(T.sandstoneWall);
  s.fill(l.wild ? [T.grass, T.tallGrass, T.grassTufts] : [T.lawn, T.lawn, T.grass]);
  const cy = Math.floor(s.h / 2) + 1;
  // Ring path and the two axes.
  for (const y of [2, s.h - 3]) s.rect(2, y, s.w - 4, 1, T.gravelPath);
  for (const x of [2, s.w - 3]) s.rect(x, 2, 1, s.h - 4, T.gravelPath);
  s.rect(cx - 1, 1, 3, s.h - 3, T.gravelPath);
  s.rect(2, cy - 1, s.w - 4, 3, T.gravelPath);
  // The platform and what stands on it.
  const memorial = has(l, /flame|samadhi|memorial|ghat/);
  const tower = !memorial && has(l, /minar|minaret|tower|pillar|instrument|step-well|baoli/);
  const pw = 14;
  const ph = 10;
  const px = cx - pw / 2;
  const py = cy - ph / 2;
  s.rect(px, py, pw, ph, memorial ? T.marble : T.sandstoneFloor);
  s.spawn = exitGate(b, "Exit");
  if (memorial) {
    s.rect(cx - 3, cy - 2, 6, 4, T.marble);
    b.overlay(cx, cy, T.eternalFlame, true);
    b.sign(cx, cy, `${l.features[0] ?? l.name}. Joote utaar ke, sar jhuka ke.`);
    s.labels.push({ x: cx - 4, y: py, w: 8, text: l.name });
  } else if (tower) {
    const building = b.building(cx - 1, cy + 2, 3, 8, { roof: T.sandstoneWall, wall: T.sandstoneWall, wallRows: 8 });
    b.overlay(cx, cy + 2, T.archway, true);
    for (let x = cx - 1; x <= cx + 1; x++) b.sign(x, cy + 2, `${l.name}. ${l.terrain}.`);
    s.labels.push({ x: cx - 4, y: building.y, w: 8, text: l.name });
  } else {
    const marble = has(l, /marble/);
    s.monument(
      cx - 4,
      cy + 2,
      8,
      7,
      { roof: T.dome, wall: marble ? T.marbleWall : T.sandstoneWall, wallRows: 3 },
      l.name,
    );
  }
  // Water channels down the middle of each axis, with fountains.
  for (let y = 4; y < py; y++) s.water(cx, y, T.waterChannel);
  for (let y = py + ph; y < s.h - 4; y++) s.water(cx, y, T.waterChannel);
  for (let x = 4; x < px; x++) s.water(x, cy, T.waterChannel);
  for (let x = px + pw; x < s.w - 4; x++) s.water(x, cy, T.waterChannel);
  for (let y = 6; y < s.h - 4; y += 5) if (b.groundAt(cx, y) === T.waterChannel) b.overlay(cx, y, T.fountain, true);
  // Trees in rows in the four lawns, ruins where there are ruins.
  s.scatter([T.tree, T.tree, T.bush], 0.2, [T.lawn, T.grass, T.tallGrass, T.grassTufts]);
  if (tower || l.wild || has(l, /ruin|arch|ruined/))
    s.scatter([T.ruinPillar, T.rock], 0.08, [T.lawn, T.grass, T.tallGrass]);
  s.signs([T.gravelPath]);

  s.stand({ x: cx + 2, y: 3 }, NPC_SPRITES.guard, "zone.guard");
  s.guide({ x: cx - 3, y: 4 });
  s.stand({ x: px - 1, y: cy + 3 }, NPC_SPRITES.student, "zone.photographer");
  s.visitors(rng.int(9, 12) + (l.wild ? 3 : 0));
  const kinds: [string, number][] = [["zone.peacock", NPC_SPRITES.peacock]];
  if (l.wild || has(l, /monkey|ruin/)) kinds.push(["zone.monkey", NPC_SPRITES.monkey]);
  s.animals(rng.int(2, 3) + (l.wild ? 4 : 0), kinds);
}

/** Inside a fort's ramparts: a sandstone avenue from the gate, palaces, ruins, maybe a moat lake. */
function fort(s: Site): void {
  const { b, rng, l, cx } = s;
  s.edge(T.rampart);
  s.fill(l.wild ? [T.grass, T.tallGrass, T.grassTufts, T.dirtTrail] : [T.lawn, T.grass, T.grass]);
  const cy = Math.floor(s.h / 2);
  s.rect(cx - 1, 1, 3, s.h - 4, T.sandstoneFloor);
  s.rect(2, cy, s.w - 4, 2, T.sandstoneFloor);
  for (const y of [2, s.h - 3]) s.rect(2, y, s.w - 4, 1, T.dirtTrail);
  for (const x of [2, s.w - 3]) s.rect(x, 2, 1, s.h - 4, T.dirtTrail);
  s.spawn = exitGate(b, "Exit");
  // Palaces off the avenues, named after the fort's own sights.
  const sights = l.features.filter((f) => /[A-Z]/.test(f.slice(1)) && f.split(" ").length <= 5);
  const lots = [
    { x: 5, bottom: cy - 3 },
    { x: cx + 4, bottom: cy - 3 },
    { x: 5, bottom: s.h - 6 },
  ];
  const water = has(l, /moat|lake|reservoir|boat|baoli|tank/);
  lots.forEach((lot, n) => {
    if (n === 2 && water) return;
    const w = Math.min(9, cx - 8);
    const marble = n === 1 && has(l, /marble|diwan/);
    s.monument(
      lot.x,
      lot.bottom,
      w,
      5,
      { roof: n === 0 ? T.dome : T.rampart, wall: marble ? T.marbleWall : T.sandstoneWall, wallRows: 2 },
      sights[n] ?? null,
    );
  });
  if (water) {
    const wx = 5;
    const wy = cy + 4;
    const ww = cx - 9;
    const wh = s.h - wy - 5;
    s.rect(wx - 1, wy - 1, ww + 2, wh + 2, T.ghatSteps);
    for (let y = wy; y < wy + wh; y++) for (let x = wx; x < wx + ww; x++) s.water(x, y);
    if (has(l, /boat/)) for (let x = wx + 1; x < wx + ww - 1; x += 3) b.overlay(x, wy + 1, T.boat, true);
    s.stand({ x: wx + ww, y: wy - 1 }, NPC_SPRITES.uncle, "zone.boatman");
  }
  // Broken walls and pillars; more of them in a ruined fort.
  const ruined = l.wild || has(l, /ruin|remains|fragment|bastion/);
  s.scatter([T.ruinPillar, T.rock, T.tree, T.bush], ruined ? 0.12 : 0.06, [T.lawn, T.grass, T.tallGrass, T.grassTufts]);
  for (let n = 0; n < (ruined ? 4 : 2); n++) {
    const y = rng.int(4, s.h - 5);
    const x0 = rng.pick([rng.int(4, cx - 8), rng.int(cx + 3, s.w - 9)]);
    for (let x = x0; x < x0 + rng.int(3, 5); x++) s.prop(x, y, T.rampart);
  }
  s.signs([T.sandstoneFloor, T.dirtTrail]);

  s.stand({ x: cx - 2, y: 3 }, NPC_SPRITES.guard, "zone.guard");
  s.stand({ x: cx + 2, y: cy + 3 }, NPC_SPRITES.guard, "zone.guard");
  s.guide({ x: cx + 2, y: 5 });
  s.stand({ x: cx - 3, y: cy - 1 }, NPC_SPRITES.student, "zone.photographer");
  s.visitors(rng.int(10, 13));
  const kinds: [string, number][] = [["zone.peacock", NPC_SPRITES.peacock]];
  if (ruined || has(l, /monkey/)) kinds.push(["zone.monkey", NPC_SPRITES.monkey]);
  if (water) kinds.push(["zone.duck", NPC_SPRITES.duck]);
  s.animals(rng.int(3, 5), kinds);
}

/** A temple, gurudwara, mosque, dargah or church: shoes off at the gate, a courtyard, the shrine. */
function shrine(s: Site): void {
  const { b, rng, l, cx } = s;
  const cat = l.category;
  const wall =
    cat === "gurudwara"
      ? T.marbleWall
      : cat === "mosque" || cat === "dargah"
        ? T.sandstoneWall
        : cat === "church"
          ? T.churchWall
          : T.templeWall;
  const roof =
    cat === "gurudwara"
      ? T.goldDome
      : cat === "mosque" || cat === "dargah"
        ? T.dome
        : cat === "church"
          ? T.roofRed
          : T.shikhara;
  s.edge(wall);
  s.fill([T.marble]);
  s.rect(1, 1, s.w - 2, 4, T.marketFloor);
  if (cat === "church") s.rect(1, 5, s.w - 2, s.h - 6, T.lawn);
  s.spawn = exitGate(b, "Exit");
  // At the gate: the shoe stand, flower and prasad stalls with their sellers.
  if (s.prop(cx - 4, 2, T.shoeStand)) b.sign(cx - 4, 2, "Joota ghar. Joote yahan, mann andar. Token mat khona.");
  const stall = cat === "gurudwara" ? T.langarCounter : cat === "church" ? T.bookPile : T.garlandStall;
  for (const x of [3, 5, 7, s.w - 8, s.w - 6, s.w - 4]) {
    if (!s.prop(x, 1, stall)) continue;
    b.sign(
      x,
      1,
      cat === "dargah"
        ? "Gulaab, chadar, itr. Dua ke saath free."
        : "Phool, chunri, prasad. Bhagwan ka rate fixed hai.",
    );
  }
  s.stand({ x: 4, y: 2 }, NPC_SPRITES.hawker, "zone.shopper", {
    name: "Phool Wala",
    lines: [
      "Phool le lo, prasad le lo! 51 ka, 101 ka, 501 ka!",
      "Chunri bhi hai, nariyal bhi. Mannat badi ho toh combo lo.",
    ],
  });
  // The shrine itself.
  const sw = 12;
  const shrineBottom = 15;
  s.monument(cx - sw / 2, shrineBottom, sw, 9, { roof, wall, wallRows: 4 }, l.name);
  // A sarovar for a gurudwara, a pool for a mosque or dargah, reflecting pools for a temple that has them.
  const pool = cat === "gurudwara" || has(l, /sarovar|pool|tank|fountain|water/);
  if (pool) {
    const pw = cat === "gurudwara" ? 16 : 8;
    for (let y = shrineBottom + 4; y < shrineBottom + 8; y++)
      for (let x = cx - pw / 2; x < cx + pw / 2; x++) s.water(x, y, T.lakeWater);
  }
  if (cat === "church")
    for (let y = shrineBottom + 3; y < s.h - 3; y += 2)
      for (let x = cx - 6; x <= cx + 5; x++) if (x !== cx && x !== cx - 1) s.prop(x, y, T.bench);
  // Langar or prasad counter, with someone serving.
  const counterY = s.h - 5;
  for (let x = 4; x < 10; x++) s.prop(x, counterY, T.langarCounter);
  for (let x = 4; x < 10; x++)
    b.sign(
      x,
      counterY,
      cat === "gurudwara" ? "Langar. Sab ke liye, bina sawaal." : "Prasad counter. Ek line. Ek ladoo.",
    );
  s.scatter([T.tree, T.bush], 0.04, [T.marble, T.lawn]);
  s.signs([T.marble, T.marketFloor, T.lawn]);

  const keeper: [string, number] =
    cat === "gurudwara"
      ? ["zone.sevadar", NPC_SPRITES.officeGuy]
      : cat === "mosque" || cat === "dargah"
        ? ["zone.khadim", NPC_SPRITES.uncle]
        : cat === "church"
          ? ["zone.guard", NPC_SPRITES.guard]
          : ["zone.pujari", NPC_SPRITES.priest];
  s.stand({ x: cx + 1, y: shrineBottom + 1 }, keeper[1], keeper[0]);
  s.stand({ x: 6, y: counterY + 1 }, keeper[1], keeper[0]);
  s.crowd(rng.int(10, 13), () =>
    rng.chance(0.15)
      ? ["zone.kid", NPC_SPRITES.kid]
      : rng.chance(0.15)
        ? ["zone.tourist", NPC_SPRITES.tourist]
        : ["zone.pilgrim", rng.pick(PEOPLE)],
  );
  if (cat === "temple") s.animals(1, [["zone.cow", NPC_SPRITES.cow]]);
}

/** River steps down to the Yamuna (or the Hindon), boats at the bottom, temples at the top. */
function ghat(s: Site): void {
  const { b, rng, l, cx } = s;
  s.edge(T.sandstoneWall);
  s.fill([T.sandstoneFloor]);
  const stepsTop = 10;
  const riverTop = 19;
  s.rect(1, stepsTop, s.w - 2, riverTop - stepsTop, T.ghatSteps);
  for (let y = riverTop; y < s.h - 1; y++) for (let x = 1; x < s.w - 1; x++) s.water(x, y);
  s.spawn = exitGate(b, "Exit");
  s.monument(3, 7, 6, 5, { roof: T.shikhara, wall: T.templeWall, wallRows: 2 }, null);
  s.monument(s.w - 9, 7, 6, 5, { roof: T.shikhara, wall: T.templeWall, wallRows: 2 }, null);
  for (let x = 2; x < s.w - 2; x += rng.int(3, 5))
    if (b.groundAt(x, riverTop) === T.lakeWater) b.overlay(x, riverTop + rng.int(0, 2), T.boat, true);
  for (let x = 1; x < s.w - 1; x++) if (rng.chance(0.2)) b.overlay(x, s.h - 2, T.reeds, true);
  s.labels.push({ x: cx - 6, y: riverTop + 3, w: 12, text: has(l, /hindon/) ? "Hindon" : "Yamuna" });
  s.scatter([T.tree, T.garlandStall], 0.06, [T.sandstoneFloor]);
  s.signs([T.sandstoneFloor, T.ghatSteps]);

  s.stand({ x: cx + 3, y: riverTop - 1 }, NPC_SPRITES.uncle, "zone.boatman");
  s.stand({ x: cx - 3, y: stepsTop + 2 }, NPC_SPRITES.priest, "zone.pujari");
  s.crowd(rng.int(8, 10), () =>
    rng.chance(0.2) ? ["zone.tourist", NPC_SPRITES.tourist] : ["zone.pilgrim", rng.pick(PEOPLE)],
  );
  s.animals(rng.int(2, 3), [
    ["zone.dog", NPC_SPRITES.dog],
    ["zone.cow", NPC_SPRITES.cow],
  ]);
  if (has(l, /bird|crane|gull/)) s.crowd(2, () => ["zone.birdwatcher", NPC_SPRITES.officeGuy]);
}

/** Signature Bridge: a riverside viewpoint and the deck striking out over the Yamuna under its pylon. */
function bridge(s: Site): void {
  const { b, rng, l, cx } = s;
  s.edge(T.boundaryWall);
  s.fill([T.lawn, T.grass]);
  const riverTop = 11;
  s.rect(1, riverTop - 2, s.w - 2, 2, T.footpath);
  for (let y = riverTop; y < s.h - 1; y++) for (let x = 1; x < s.w - 1; x++) s.water(x, y);
  s.rect(cx - 2, riverTop - 2, 4, s.h - riverTop + 1, T.bridgeDeck);
  s.rect(cx - 1, 1, 2, riverTop - 2, T.gravelPath);
  s.spawn = exitGate(b, "Exit");
  for (let x = 1; x < s.w - 1; x++)
    if (b.groundAt(x, riverTop) === T.lakeWater) b.overlay(x, riverTop, T.railing, true);
  for (let y = riverTop + 4; y < riverTop + 12; y++) {
    b.solid(cx - 3, y, T.pylon);
    b.solid(cx + 2, y, T.pylon);
  }
  s.labels.push({ x: cx - 6, y: riverTop + 2, w: 12, text: l.name });
  for (let x = 2; x < s.w - 2; x += rng.int(5, 8))
    if (Math.abs(x - cx) > 4) b.overlay(x, rng.int(riverTop + 3, s.h - 3), T.boat, true);
  s.scatter([T.tree, T.bench, T.bush], 0.1, [T.lawn, T.grass]);
  s.signs([T.footpath, T.gravelPath, T.bridgeDeck]);

  s.stand({ x: cx - 2, y: riverTop + 6 }, NPC_SPRITES.student, "zone.photographer");
  s.visitors(rng.int(8, 10));
  s.animals(1, [["zone.dog", NPC_SPRITES.dog]]);
}

/** India Gate and Kartavya Path: the arch, the flame, lawns, canals, a boating pond, ice-cream and balloons. */
function boulevard(s: Site): void {
  const { b, rng, l, cx } = s;
  s.edge(T.boundaryWall);
  s.fill([T.lawn, T.lawn, T.grass]);
  s.rect(cx - 1, 1, 2, 3, T.sandstoneFloor);
  s.rect(cx - 9, 3, 18, 12, T.sandstoneFloor);
  s.rect(cx - 2, 15, 4, s.h - 16, T.sandstoneFloor);
  s.rect(1, 22, s.w - 2, 2, T.gravelPath);
  s.spawn = exitGate(b, "Exit");
  // The arch, with the eternal flame in front.
  const arch = l.id === "india-gate";
  if (arch) {
    b.building(cx - 3, 10, 6, 6, { roof: T.rampart, wall: T.sandstoneWall, wallRows: 4 });
    for (let y = 8; y <= 10; y++) for (const x of [cx - 1, cx]) b.overlay(x, y, T.archway, true);
    for (let x = cx - 3; x < cx + 3; x++)
      b.sign(x, 10, "India Gate. 'To the dead of the Indian armies...' Sar jhukao, phir selfie lo.");
    s.labels.push({ x: cx - 4, y: 6, w: 8, text: "India Gate" });
    b.overlay(cx, 13, T.eternalFlame, true);
    b.sign(cx, 13, "Amar Jawan. The flame that never goes out.");
  } else s.labels.push({ x: cx - 6, y: 5, w: 12, text: l.name });
  // Canals either side of the path, crossed every few rows.
  for (const x of [cx - 6, cx + 5])
    for (let y = 16; y < s.h - 2; y++) if (y !== 22 && y !== 23 && (y - 16) % 7 !== 6) s.water(x, y, T.waterChannel);
  // The boating pond.
  const px = 3;
  const py = 26;
  for (let y = py; y < py + 6; y++) for (let x = px; x < px + 8; x++) s.water(x, y);
  for (let x = px + 1; x < px + 7; x += 2) b.overlay(x, py + 2, T.boat, true);
  s.scatter([T.tree, T.tree, T.bush], 0.12, [T.lawn, T.grass]);
  s.signs([T.sandstoneFloor, T.gravelPath]);

  for (const [x, y] of [
    [cx - 4, 16],
    [cx + 3, 19],
    [cx - 4, 28],
  ] as const)
    if (s.prop(x, y, T.thandiCart))
      s.stand({ x: x + (x < cx ? 1 : -1), y }, NPC_SPRITES.hawker, "zone.ice-cream", npcCharacter("zone.ice-cream"));
  for (const [x, y] of [
    [cx + 3, 26],
    [cx - 8, 13],
  ] as const)
    if (s.prop(x, y, T.balloons)) s.stand({ x: x + 1, y }, NPC_SPRITES.hawker, "zone.balloon");
  s.stand({ x: px + 8, y: py - 1 }, NPC_SPRITES.uncle, "zone.boatman");
  s.stand({ x: cx - 4, y: 4 }, NPC_SPRITES.guard, "zone.guard");
  s.stand({ x: cx + 3, y: 4 }, NPC_SPRITES.guard, "zone.guard");
  s.stand({ x: cx + 2, y: 14 }, NPC_SPRITES.student, "zone.photographer");
  for (let n = 0; n < 4; n++) {
    const x = rng.pick([rng.int(3, cx - 9), rng.int(cx + 8, s.w - 4)]);
    const y = rng.int(16, s.h - 4);
    if (!b.isFree(x, y) || !b.isFree(x + 1, y)) continue;
    b.ground[b.i(x, y)] = T.picnicMat;
    b.ground[b.i(x + 1, y)] = T.picnicMat;
    s.stand({ x, y }, rng.pick(PEOPLE), "zone.family");
  }
  s.visitors(rng.int(14, 17));
  s.animals(3, [
    ["zone.duck", NPC_SPRITES.duck],
    ["zone.dog", NPC_SPRITES.dog],
  ]);
}

const LAYOUTS: Record<Layout, (s: Site) => void> = {
  wild,
  lake,
  garden,
  monument: monumentLayout,
  fort,
  shrine,
  ghat,
  bridge,
  boulevard,
};

export function generateLandmark(l: Landmark): ZoneMap {
  const layout = layoutOf(l);
  const { w, h } = sizeOf(layout, l.wild);
  const rng = seededRng(`landmark:${l.id}`);
  const b = new Builder(w, h, rng);
  const s = new Site(b, rng, l);
  LAYOUTS[layout](s);
  s.labels.unshift({ x: s.cx - 7, y: 0, w: 14, text: l.name });
  return finish(b, l.name, s.labels, s.spawn);
}
