import { keepOutTiles } from "../world/crowd";
import { doorFront, EMPTY, type GridTile, reachableFrom, type StreetNpc, type WalkMap } from "../world/neighbourhood";
import { type Rng, seededRng } from "../world/random";
import { NPC_SPRITES, T } from "../world/tiles";
import type { StreetEventId } from "./events";
import { type Decor, type Festival, isFestivalCentre } from "./festivals";
import { festivalStall, SEASON_STALLS, type Stall } from "./stalls";
import type { WorldDay } from "./today";

/**
 * Dresses a street for the day: the season's hawker and the festival's, the street event's cast
 * and props, festival decorations (kites on roofs, lights along the eaves, rangoli by doors,
 * colour on the ground, a pandal or Ravan at the festival's centres), a winter bonfire, and
 * puddles on a waterlogged road. Pure and seeded by the place and day, so the street looks the
 * same to everyone. Nothing it adds closes off a tile that could be walked to before.
 */
export type Dressed<M extends WalkMap> = M & {
  /** The event the cast belongs to, if one is on. */
  event: StreetEventId | null;
};

const ROAD = new Set<number>([T.road, T.roadDashH, T.roadDashV]);
const PUDDLES = new Set<number>([T.puddle, T.puddleRipple]);

/** Whether a tile is a puddle the Player splashes through (a little slower). */
export function isPuddle(map: Pick<WalkMap, "deco" | "width">, t: GridTile): boolean {
  return PUDDLES.has(map.deco[t.y * map.width + t.x] ?? EMPTY);
}

/** Decorations strung along the eaves, by festival decor. */
const EAVES: Partial<Record<Decor, number>> = {
  lights: T.stringLights,
  marigold: T.marigoldGarland,
  tiranga: T.tirangaBunting,
  lanterns: T.eidLantern,
  stars: T.starLantern,
};

class Dresser<M extends WalkMap> {
  readonly map: M;
  readonly W: number;
  readonly taken: Set<number>;
  readonly keepOut: Set<number>;
  reach: Set<number>;

  constructor(map: M) {
    this.map = {
      ...map,
      deco: [...map.deco],
      collide: [...map.collide],
      npcs: [...map.npcs],
    };
    this.W = map.width;
    this.keepOut = keepOutTiles(map);
    this.taken = new Set([...map.npcs.map((n) => this.k(n.tile)), this.k(map.spawn)]);
    this.reach = reachableFrom(this.map, map.spawn);
  }

  k(t: GridTile): number {
    return t.y * this.W + t.x;
  }

  inside(t: GridTile): boolean {
    return t.x > 0 && t.y > 0 && t.x < this.W - 1 && t.y < this.map.height - 1;
  }

  /** A reachable, empty, unclaimed tile that is not a doorway. */
  open(t: GridTile): boolean {
    const k = this.k(t);
    return (
      this.inside(t) &&
      this.reach.has(k) &&
      !this.keepOut.has(k) &&
      !this.taken.has(k) &&
      this.map.deco[k] === EMPTY &&
      this.map.collide[k] === false
    );
  }

  /** Tiles in rings round `near`, nearest first (skipping the ones right beside it). */
  *rings(near: GridTile, from = 2, to = 14): Generator<GridTile> {
    for (let d = from; d < to; d++)
      for (let dy = -d; dy <= d; dy++)
        for (let dx = -d; dx <= d; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
          yield { x: near.x + dx, y: near.y + dy };
        }
  }

  /** Puts a walk-over overlay on an open tile. */
  paint(t: GridTile, frame: number): boolean {
    if (!this.open(t)) return false;
    this.map.deco[this.k(t)] = frame;
    return true;
  }

  /** Puts a solid prop on an open tile, unless that would cut anyone off from anywhere. */
  place(t: GridTile, frame: number): boolean {
    if (!this.open(t)) return false;
    const k = this.k(t);
    this.map.collide[k] = true;
    const after = reachableFrom(this.map, this.map.spawn);
    if (after.size !== this.reach.size - 1) {
      this.map.collide[k] = false;
      return false;
    }
    this.map.deco[k] = frame;
    this.reach = after;
    return true;
  }

  /** Someone standing still on an open tile. */
  stand(t: GridTile, npc: Omit<StreetNpc, "tile">): boolean {
    if (!this.open(t)) return false;
    this.taken.add(this.k(t));
    this.map.npcs.push({ ...npc, tile: { ...t } });
    return true;
  }

  /** A hawker with their cart beside them, on the first spot round `near` that fits both. */
  stall(near: GridTile, stall: Stall, skip: number): boolean {
    let seen = 0;
    for (const t of this.rings(near, 3)) {
      if (!this.open(t)) continue;
      const cart = { x: t.x + 1, y: t.y };
      if (!this.open(cart)) continue;
      if (seen++ < skip) continue;
      if (!this.place(cart, stall.cart)) continue;
      this.stand(t, {
        sprite: NPC_SPRITES.hawker,
        lineSetId: "season.stall",
        wander: false,
        facing: "down",
        name: stall.vendor,
        lines: stall.lines,
      });
      return true;
    }
    return false;
  }

  /** A row of free tiles `n` long round `near`, if there is one. */
  row(near: GridTile, n: number, ok: (t: GridTile) => boolean = (t) => this.open(t)): GridTile[] | null {
    for (const t of this.rings(near, 2)) {
      const tiles = Array.from({ length: n }, (_, i) => ({ x: t.x + i, y: t.y }));
      if (tiles.every(ok)) return tiles;
    }
    return null;
  }
}

/** Dresses a street (see `Dressed`); `placeKey` is `kind:id`. */
export function dressStreet<M extends WalkMap>(map: M, day: WorldDay, placeKey: string): Dressed<M> {
  const d = new Dresser(map);
  const rng = seededRng(`dress:${placeKey}:${day.day.year}-${day.day.month}-${day.day.day}`);
  const spawn = map.spawn;

  // The day's street event first, close to where the Player arrives.
  const event = day.event;
  if (event) {
    const row = event.id === "cow" ? d.row(spawn, 1, (t) => d.open(t) && ROAD.has(map.ground[d.k(t)] ?? -1)) : null;
    const where = row ?? d.row(spawn, event.cast.length + event.props.length);
    if (where) {
      event.cast.forEach((c, i) => {
        const t = where[i];
        if (!t) return;
        d.stand(t, {
          sprite: c.sprite,
          lineSetId: `event.${event.id}`,
          wander: false,
          facing: "down",
          name: c.name,
          lines: c.lines,
          event: event.id,
          ...(c.pose ? { pose: c.pose } : {}),
        });
      });
      event.props.forEach((frame, i) => {
        const t = where[event.cast.length + i];
        if (t) d.place(t, frame);
      });
    }
  }

  // The season's hawker, and each festival's, a little way off.
  const stalls: Stall[] = [SEASON_STALLS[day.season], ...day.festivals.map((f) => festivalStall(f.festival))];
  const seenVendors = new Set<string>();
  stalls.forEach((s, i) => {
    if (seenVendors.has(s.vendor)) return;
    seenVendors.add(s.vendor);
    d.stall(spawn, s, i * 3);
  });

  // A winter evening: a bonfire with people round it, and a chai angithi.
  const evening = day.hour >= 17 || day.hour < 8;
  if (day.season === "winter" && evening) {
    for (const t of d.rings(spawn, 4)) {
      if (!d.open(t) || !d.open({ x: t.x - 1, y: t.y }) || !d.open({ x: t.x + 1, y: t.y })) continue;
      if (!d.place(t, T.bonfire)) continue;
      d.stand(
        { x: t.x - 1, y: t.y },
        {
          sprite: NPC_SPRITES.uncle,
          lineSetId: "season.bonfire",
          wander: false,
          facing: "right",
          name: "Aag Seko Uncle",
          lines: [
            "Aao, haath sek lo. Is thand mein yahi asli heater hai.",
            "Moongphali le aaye? Aag ke paas moongphali ka maza hi alag hai.",
          ],
        },
      );
      d.stand(
        { x: t.x + 1, y: t.y },
        {
          sprite: NPC_SPRITES.aunty,
          lineSetId: "season.bonfire",
          wander: false,
          facing: "left",
          name: "Shawl Wali Didi",
          lines: [
            "Shawl, monkey cap, aur do jodi mozze. Phir bhi thand!",
            "Kohra itna hai ki metro bhi aaram se chal rahi hai.",
          ],
        },
      );
      break;
    }
  }

  // Festival decorations.
  dressFestive(d, day, rng, 1);
  const centre = (f: Festival) => isFestivalCentre(f, placeKey);
  const atCentre = day.festivals.filter((f) => centre(f.festival)).flatMap((f) => f.festival.decor);
  for (const big of atCentre) {
    if (big === "pandal") placeNear(d, spawn, [T.pandal]);
    if (big === "effigy") placeColumn(d, spawn, [T.effigyTop, T.effigyBottom]);
    if (big === "ghat") {
      const row = d.row(spawn, 4);
      if (row) for (const t of row) d.paint(t, T.ghat);
    }
    if (big === "langar") placeNear(d, spawn, [T.festivalStall]);
    if (big === "tiranga") {
      // Republic Day near Kartavya Path: the road beyond is closed.
      const row = d.row(spawn, 4);
      if (row) {
        for (const t of row.slice(1)) d.place(t, T.barricade);
        d.stand(row[0] as GridTile, {
          sprite: NPC_SPRITES.guard,
          lineSetId: "festival.road-closed",
          wander: false,
          facing: "down",
          name: "Delhi Police",
          lines: [
            "Aage Kartavya Path ki taraf road band hai, parade ke liye. Metro le lo, beta.",
            "Pass hai? Toh gate number 4 se. Nahi hai? Toh TV pe dekho, wahan best view hai.",
          ],
          event: "road-closed",
        });
      }
    }
  }

  if (day.waterlogged) dressPuddles(d, rng, 12);

  return { ...d.map, event: event?.id ?? null };
}

/**
 * Dresses a market or landmark Zone, more lightly than a street: the festival's decorations
 * (half as many splashes) and puddles when the street outside is waterlogged. No hawkers, cast
 * or centre-piece: those stay in the street. Weather and flowers are the scene's overlay.
 */
export function dressZone<M extends WalkMap>(map: M, day: WorldDay, placeKey: string): M {
  if (day.festivals.length === 0 && !day.waterlogged) return map;
  const d = new Dresser(map);
  const rng = seededRng(`dress-zone:${placeKey}:${day.day.year}-${day.day.month}-${day.day.day}`);
  dressFestive(d, day, rng, 0.5);
  if (day.waterlogged) dressPuddles(d, rng, 6);
  return d.map;
}

/** The lights or garlands today's festivals hang on indoor walls; empty on an ordinary day. */
export function indoorFrames(day: Pick<WorldDay, "festivals">): number[] {
  return eavesFrames(new Set(day.festivals.flatMap((f) => f.festival.decor)));
}

/**
 * Indoors (a shop, an office, a mall, a station concourse) during a festival: lights or garlands
 * along the walls the Player can see, on every other wall tile above the floor. No weather.
 */
export function dressIndoors<M extends WalkMap>(map: M, day: Pick<WorldDay, "festivals">): M {
  const frames = indoorFrames(day);
  if (frames.length === 0) return map;
  const W = map.width;
  const deco = [...map.deco];
  for (let y = 0; y < map.height - 1; y++)
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      const below = k + W;
      // A wall tile with open floor in front of it.
      if (map.build[k] === EMPTY || !map.collide[k] || map.collide[below] || deco[k] !== EMPTY) continue;
      if ((x + y) % 2 !== 0) continue;
      deco[k] = frames[Math.floor(x / 2) % frames.length] as number;
    }
  return { ...map, deco };
}

/** The festival's eaves lights, kites, colour splashes and rangoli; `amount` scales the scatter. */
function dressFestive<M extends WalkMap>(d: Dresser<M>, day: WorldDay, rng: Rng, amount: number): void {
  const decor = new Set<Decor>(day.festivals.flatMap((f) => f.festival.decor));
  dressEaves(d, decor);
  if (decor.has("kites")) dressRoofs(d, rng, T.kite, Math.round(8 * amount));
  if (decor.has("colours")) scatter(d, rng, T.colourSplash, Math.round(14 * amount));
  if (decor.has("diyas"))
    for (const door of d.map.doors) d.paint({ x: doorFront(door).x + 1, y: doorFront(door).y }, T.rangoli);
}

/** Puddles on the road nearest the spawn. */
function dressPuddles<M extends WalkMap>(d: Dresser<M>, rng: Rng, most: number): void {
  const { map } = d;
  const spawn = map.spawn;
  const roads: GridTile[] = [];
  for (let y = 1; y < map.height - 1; y++)
    for (let x = 1; x < map.width - 1; x++) if (ROAD.has(map.ground[y * map.width + x] ?? -1)) roads.push({ x, y });
  roads.sort(
    (a, b) => Math.abs(a.x - spawn.x) + Math.abs(a.y - spawn.y) - (Math.abs(b.x - spawn.x) + Math.abs(b.y - spawn.y)),
  );
  let laid = 0;
  for (const t of roads.slice(0, 40)) {
    if (laid >= most) break;
    if (rng.chance(0.6) && d.paint(t, rng.chance(0.5) ? T.puddle : T.puddleRipple)) laid++;
  }
}

function eavesFrames(decor: Set<Decor>): number[] {
  return [...decor].map((x) => EAVES[x]).filter((f): f is number => f !== undefined);
}

/** Garlands, lights or flags along the lowest roof row of each building. */
function dressEaves<M extends WalkMap>(d: Dresser<M>, decor: Set<Decor>): void {
  const frames = eavesFrames(decor);
  if (frames.length === 0) return;
  for (const b of d.map.buildings) {
    if (b.roofRows === 0) continue;
    const y = b.y + b.roofRows - 1;
    for (let x = b.x; x < b.x + b.w; x++) {
      const k = y * d.W + x;
      if (d.map.deco[k] !== EMPTY) continue;
      d.map.deco[k] = frames[(x + y) % frames.length] as number;
    }
  }
}

/** Kites over the rooftops. */
function dressRoofs<M extends WalkMap>(d: Dresser<M>, rng: Rng, frame: number, count: number): void {
  const roofs: number[] = [];
  for (const b of d.map.buildings)
    for (let y = b.y; y < b.y + Math.max(0, b.roofRows - 1); y++)
      for (let x = b.x; x < b.x + b.w; x++) if (d.map.deco[y * d.W + x] === EMPTY) roofs.push(y * d.W + x);
  for (const k of rng.shuffle(roofs).slice(0, count)) d.map.deco[k] = frame;
}

/** Walk-over splashes on open ground. */
function scatter<M extends WalkMap>(d: Dresser<M>, rng: Rng, frame: number, count: number): void {
  const spots: GridTile[] = [];
  for (const k of d.reach) spots.push({ x: k % d.W, y: Math.floor(k / d.W) });
  let laid = 0;
  for (const t of rng.shuffle(spots)) {
    if (laid >= count) break;
    if (d.paint(t, frame)) laid++;
  }
}

function placeNear<M extends WalkMap>(d: Dresser<M>, near: GridTile, frames: number[]): void {
  for (const t of d.rings(near, 4)) if (frames[0] !== undefined && d.place(t, frames[0])) return;
}

/** A two-tile-tall prop (Ravan): top above bottom. */
function placeColumn<M extends WalkMap>(d: Dresser<M>, near: GridTile, [top, bottom]: number[]): void {
  if (top === undefined || bottom === undefined) return;
  for (const t of d.rings(near, 4)) {
    const above = { x: t.x, y: t.y - 1 };
    if (!d.open(t) || !d.open(above)) continue;
    if (!d.place(above, top)) continue;
    if (d.place(t, bottom)) return;
    d.map.deco[d.k(above)] = EMPTY;
    d.map.collide[d.k(above)] = false;
    d.reach = reachableFrom(d.map, d.map.spawn);
  }
}
