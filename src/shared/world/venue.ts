import type { Outlet, OutletKind } from "../schema/world";
import {
  EMPTY,
  type GridTile,
  reachableFrom,
  type StreetDoor,
  type StreetNpc,
  type StreetSign,
  type WalkMap,
} from "./neighbourhood";
import { type OfficeTheme, officeTheme } from "./office-theme";
import { type Rng, seededRng } from "./random";
import { NPC_SPRITES, T } from "./tiles";

/**
 * Generated interiors (ADR 0007): the inside of an Outlet or an office tower, in the same
 * shape as a neighbourhood so the street scene walks it the same way. Pure and seeded,
 * so every Player sees the same room.
 */

/** Where the brand name goes on the top wall: `w` tiles from `x` on row `y`. */
export type Plaque = { x: number; y: number; w: number };

export type Venue = WalkMap & {
  /** The name on the wall, for example "McDonald's" or "Macrosoft". */
  title: string;
  plaque: Plaque;
  /** Names over meeting rooms and on the reception's brand wall. */
  labels: VenueLabel[];
  /** Which layout was used, for tests and notes ("cafe", "cubicles"...). */
  style: string;
  /** In an office: where its office life happens. */
  office?: OfficeSpots;
};

/**
 * The places in an office the Player uses, the same in every building: the biometric machine to
 * punch in at, the chai point with a seat for each friend (office buddy first, at the counter),
 * the pantry counter (birthday cakes, Diwali mithai) with its table, and in a Company's own tower
 * the Player's desk.
 */
export type OfficeSpots = {
  theme: OfficeTheme;
  punch: GridTile;
  friendSeats: GridTile[];
  pantry: GridTile[];
  /** The pantry table where an event's cake or mithai goes. */
  eventTable: GridTile;
  desk: GridTile | null;
};

/** The inside of an Outlet. `seed` is unique per place and Outlet, for example "hub:cyber-city:3". */
export type OutletVenue = { kind: "outlet"; outlet: Outlet; seed: string };
/**
 * An office tower. `company` is the parody Company's id when the tower is theirs; `hub` and `city`
 * say which building it is (see office-theme.ts), a Gurugram glass tower when not given.
 */
export type OfficeVenue = { kind: "office"; label: string; company?: string; hub?: string; city?: string };

/** The office layouts. The five Companies have their own; other towers get one by seed. */
export type OfficeStyle = "open" | "cubicles" | "pods" | "training" | "startup" | "consulting";

const STAFF_SPRITES = [NPC_SPRITES.officeGuy, NPC_SPRITES.officeWoman, NPC_SPRITES.student];
const CUSTOMER_SPRITES = [NPC_SPRITES.officeGuy, NPC_SPRITES.officeWoman, NPC_SPRITES.student, NPC_SPRITES.aunty];
const NO_SIGN = "";
/** Indoor tile from the Tiled rooms' part of the tileset. */
const OFFICE_CARPET = 8;

/** A room under construction: walls round the edge, an exit in the middle of the bottom wall. */
export class Room {
  readonly ground: number[];
  readonly build: number[];
  readonly deco: number[];
  readonly collide: boolean[];
  readonly reserved: boolean[];
  readonly doors: StreetDoor[] = [];
  readonly npcs: StreetNpc[] = [];
  readonly signs: StreetSign[] = [];
  readonly exit: GridTile;
  /** The tile inside the exit, where the Player arrives. */
  readonly spawn: GridTile;

  constructor(
    readonly width: number,
    readonly height: number,
    floor: number,
    readonly rng: Rng,
  ) {
    const n = width * height;
    this.ground = new Array(n).fill(floor);
    this.build = new Array(n).fill(EMPTY);
    this.deco = new Array(n).fill(EMPTY);
    this.collide = new Array(n).fill(false);
    this.reserved = new Array(n).fill(false);
    // Two rows of wall at the top (things hang on the lower one), one round the rest.
    for (let x = 0; x < width; x++) {
      this.wall(x, 0);
      this.wall(x, 1);
      this.wall(x, height - 1);
    }
    for (let y = 0; y < height; y++) {
      this.wall(0, y);
      this.wall(width - 1, y);
    }
    this.exit = { x: Math.floor(width / 2), y: height - 1 };
    this.spawn = { x: this.exit.x, y: height - 2 };
    this.put(this.exit.x, this.exit.y, T.exitDoor);
    this.doors.push({ tile: this.exit, target: "exit", label: "Exit", facing: "up" });
    // Keep a clear way in: the row inside the exit and the column up from it.
    for (let x = 1; x < width - 1; x++) this.reserve(x, height - 2);
    this.reserve(this.spawn.x, height - 3);
  }

  i(x: number, y: number): number {
    return y * this.width + x;
  }

  inside(x: number, y: number): boolean {
    return x > 0 && y > 1 && x < this.width - 1 && y < this.height - 1;
  }

  wall(x: number, y: number): void {
    const k = this.i(x, y);
    this.build[k] = T.interiorWall;
    this.collide[k] = true;
  }

  floor(x: number, y: number, w: number, h: number, tile: number): void {
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) if (this.inside(xx, yy)) this.ground[this.i(xx, yy)] = tile;
  }

  /** Furniture (or anything on the deco layer); it blocks unless `blocks` is false. */
  put(x: number, y: number, tile: number, blocks = true): void {
    const k = this.i(x, y);
    this.deco[k] = tile;
    if (blocks) this.collide[k] = true;
  }

  /** A solid tile on the build layer, like a glass partition. */
  solid(x: number, y: number, tile: number): void {
    const k = this.i(x, y);
    this.build[k] = tile;
    this.collide[k] = true;
  }

  reserve(x: number, y: number): void {
    this.reserved[this.i(x, y)] = true;
  }

  isFree(x: number, y: number): boolean {
    const k = this.i(x, y);
    return this.inside(x, y) && !this.collide[k] && !this.reserved[k] && this.deco[k] === EMPTY;
  }

  /** Furniture only where it leaves the way clear. */
  place(x: number, y: number, tile: number): boolean {
    if (!this.isFree(x, y)) return false;
    this.put(x, y, tile);
    return true;
  }

  sign(x: number, y: number, text: string): void {
    if (text) this.signs.push({ tile: { x, y }, text });
  }

  /** Something hung on the top wall (row 1), readable from below. */
  onWall(x: number, tile: number, text: string): void {
    if (x < 1 || x > this.width - 2) return;
    this.put(x, 1, tile);
    this.sign(x, 1, text);
  }

  npc(
    x: number,
    y: number,
    sprite: number,
    lineSetId: string,
    wander: boolean,
    pose: Pick<StreetNpc, "facing" | "seated"> = {},
  ): void {
    this.npcs.push({ tile: { x, y }, sprite, lineSetId, wander, ...pose });
    this.reserve(x, y);
  }

  /** A counter from `x0` to `x1` on row `y`, staff standing on the row above it. */
  counter(x0: number, x1: number, y: number, tile: number = T.counter): void {
    for (let x = x0; x <= x1; x++) this.put(x, y, tile);
  }
}

/** Chance someone is sitting in a given chair at a table. */
const SEATED = 0.4;

/**
 * Rows of tables with a chair beside each, leaving an aisle every other row and column. Some
 * chairs have a customer in them, eating, facing the table.
 */
function tables(r: Room, x0: number, y0: number, x1: number, y1: number, table: number, chairs: boolean): void {
  for (let y = y0; y <= y1; y += 2)
    for (let x = x0; x + (chairs ? 1 : 0) <= x1; x += chairs ? 4 : 3) {
      if (chairs) {
        if (!r.isFree(x, y) || !r.isFree(x + 1, y)) continue;
        sitOrChair(r, x, y, "right");
        r.put(x + 1, y, table);
        if (x + 2 <= x1 && r.isFree(x + 2, y) && r.rng.chance(0.6)) sitOrChair(r, x + 2, y, "left");
      } else r.place(x, y, table);
    }
}

/** A chair at a table: a customer sitting in it facing the table, or an empty chair in the way. */
function sitOrChair(r: Room, x: number, y: number, facing: "left" | "right"): void {
  if (r.rng.chance(SEATED)) {
    r.put(x, y, T.chair, false);
    r.npc(x, y, r.rng.pick(CUSTOMER_SPRITES), "venue.customer", false, { facing, seated: true });
  } else r.put(x, y, T.chair);
}

/** A short queue of customers facing a counter, from (x, y) downward. */
function queue(r: Room, x: number, y: number, length: number): void {
  for (let i = 0; i < length; i++) {
    if (!r.isFree(x, y + i)) return;
    r.npc(x, y + i, r.rng.pick(CUSTOMER_SPRITES), "venue.customer", false, { facing: "up" });
  }
}

/** Plants in the corners of the floor that are still free. */
function plants(r: Room): void {
  for (const [x, y] of [
    [1, 2],
    [r.width - 2, 2],
    [1, r.height - 2],
    [r.width - 2, r.height - 2],
  ] as const)
    if (r.rng.chance(0.8)) {
      // The bottom corners are on the kept-clear row inside the door, but out of the way.
      if (y === r.height - 2) r.reserved[r.i(x, y)] = false;
      r.place(x, y, T.plantPot);
    }
}

function staff(r: Room, x: number, y: number, lineSetId: string): void {
  if (r.inside(x, y) && !r.collide[r.i(x, y)]) r.npc(x, y, r.rng.pick(STAFF_SPRITES), lineSetId, false);
}

/** A few people wandering the reachable floor. */
function crowd(r: Room, count: number, lineSetIds: string[], sprites: number[] = CUSTOMER_SPRITES): void {
  const reach = reachable(r);
  for (let n = 0; n < count; n++) {
    for (let tries = 0; tries < 100; tries++) {
      const x = r.rng.int(1, r.width - 2);
      const y = r.rng.int(2, r.height - 3);
      if (Math.abs(x - r.spawn.x) + Math.abs(y - r.spawn.y) < 3) continue;
      if (!r.isFree(x, y) || !reach.has(r.i(x, y))) continue;
      r.npc(x, y, r.rng.pick(sprites), r.rng.pick(lineSetIds), true);
      break;
    }
  }
}

function reachable(r: Room): Set<number> {
  const seen = new Set<number>([r.i(r.spawn.x, r.spawn.y)]);
  const queue = [r.spawn];
  for (let head = 0; head < queue.length; head++) {
    const c = queue[head] as GridTile;
    for (const [dx, dy] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ] as const) {
      const x = c.x + dx;
      const y = c.y + dy;
      const k = r.i(x, y);
      if (x < 0 || y < 0 || x >= r.width || y >= r.height || seen.has(k) || r.collide[k]) continue;
      seen.add(k);
      queue.push({ x, y });
    }
  }
  return seen;
}

/** Fills row 1 from `x0` to `x1` with menu boards. */
function menus(r: Room, x0: number, x1: number, text: string): void {
  for (let x = x0; x <= x1; x++) if (r.deco[r.i(x, 1)] === EMPTY) r.onWall(x, T.menuBoard, text);
}

// ---- Outlets ----

const MENU: Record<OutletKind, string> = {
  cafe: "Menu: Cappuccino Rs 290. Same cappuccino, 'artisanal', Rs 390. Water: ask nicely.",
  qsr: "Menu: Burger Rs 99. Burger with cheese Rs 159. Cheese, it turns out, is Rs 60.",
  restaurant: "Today's specials: whatever the chef feels like. Prices: whatever the owner feels like.",
  bar: "Happy hours 12-8: buy one, regret one free.",
  hotel: "Lobby lounge: High tea Rs 1,850 plus taxes. Low tea not served.",
  bookstore: "Bestsellers: 1. How to Get Rich. 2. How to Get Rich (2nd edn). 3. Cookbooks.",
  mall: "Floor guide: Ground - Sale. First - Sale. Second - Food court. Third - Parking regret.",
  cinema: "Now showing: a 3-hour film with a 20-minute interval and a 40-minute popcorn queue.",
  sweets: "Kaju katli Rs 1,200/kg. Rasgulla Rs 400/kg. Gift box Rs 200 extra for the box.",
  bakery: "Fresh today: bread, cake, pastries. Fresh yesterday: also bread, cake, pastries.",
  store: "Sale: Flat 50% off*. *On items already 100% marked up.",
  dhaba: "Dal makhani, butter naan, lassi. Diet coke also available, for comedy.",
};

const STAFF: Record<OutletKind, string> = {
  cafe: "venue.barista",
  qsr: "venue.cashier",
  restaurant: "venue.waiter",
  bar: "venue.bartender",
  hotel: "venue.receptionist",
  bookstore: "venue.bookseller",
  mall: "venue.shopkeeper",
  cinema: "venue.usher",
  sweets: "venue.halwai",
  bakery: "venue.halwai",
  store: "venue.shopkeeper",
  dhaba: "venue.dhaba-owner",
};

const SIZES: Record<OutletKind, [number, number]> = {
  cafe: [14, 11],
  qsr: [16, 12],
  restaurant: [16, 12],
  bar: [14, 11],
  hotel: [20, 14],
  bookstore: [16, 12],
  mall: [22, 16],
  cinema: [18, 13],
  sweets: [12, 10],
  bakery: [12, 10],
  store: [14, 11],
  dhaba: [14, 11],
};

const FLOORS: Record<OutletKind, number[]> = {
  cafe: [T.floorWood],
  qsr: [T.floorChecker],
  restaurant: [T.floorWood, T.marble],
  bar: [T.floorWood, T.floorChecker],
  hotel: [T.marble],
  bookstore: [T.floorWood],
  mall: [T.marble],
  cinema: [T.carpetRed],
  sweets: [T.marble, T.floorChecker],
  bakery: [T.floorChecker, T.floorWood],
  store: [T.floorWood, T.concrete],
  dhaba: [T.concrete],
};

function cafe(r: Room, menu: string): void {
  const { width: w } = r;
  r.counter(2, 6, 4);
  r.put(3, 4, T.coffeeMachine);
  menus(r, 1, 4, menu);
  staff(r, 4, 3, "venue.barista");
  queue(r, 4, 5, r.rng.int(1, 2));
  // A sofa corner with a rug.
  r.floor(w - 5, 3, 4, 3, T.rug);
  for (let x = w - 4; x <= w - 2; x++) r.place(x, 3, T.sofa);
  r.place(w - 3, 4, T.table);
  tables(r, 2, 6, w - 3, r.height - 4, T.table, true);
}

function qsr(r: Room, menu: string): void {
  const { width: w } = r;
  for (let x = 1; x < w - 1; x++) r.put(x, 2, x % 3 === 0 ? T.coffeeMachine : T.fryer);
  r.counter(1, w - 2, 4);
  menus(r, 1, w - 2, menu);
  for (const x of [3, 6, w - 4]) staff(r, x, 3, "venue.cashier");
  // Lunch rush: a queue at two of the tills.
  queue(r, 3, 5, r.rng.int(1, 3));
  queue(r, 6, 5, r.rng.int(0, 2));
  tables(r, 2, 6, w - 3, r.height - 4, T.table, true);
}

function restaurant(r: Room): void {
  const { width: w, height: h } = r;
  for (let y = 3; y < h - 3; y += 4) r.floor(2, y, w - 4, 3, T.rug);
  r.counter(1, 4, 3);
  staff(r, 2, 2, "venue.waiter");
  tables(r, 2, 5, w - 3, h - 4, T.table, true);
  // The waiter walks the floor.
  crowd(r, 1, ["venue.waiter"], [NPC_SPRITES.uncle]);
}

function bar(r: Room): void {
  const { width: w, height: h } = r;
  for (let x = 1; x < w - 1; x++) r.put(x, 1, T.backBar);
  r.counter(2, w - 3, 3, T.barCounter);
  staff(r, Math.floor(w / 2), 2, "venue.bartender");
  // Stools along the bar, a few with someone on them.
  for (let x = 2; x <= w - 3; x += 2) {
    if (!r.isFree(x, 4)) continue;
    if (r.rng.chance(0.4)) {
      r.put(x, 4, T.barStool, false);
      r.npc(x, 4, r.rng.pick(CUSTOMER_SPRITES), "venue.customer", false, { facing: "up", seated: true });
    } else r.put(x, 4, T.barStool);
  }
  // Booths down the sides.
  for (let y = 6; y < h - 3; y += 2) {
    r.place(1, y, T.sofa);
    r.place(2, y, T.table);
    r.place(w - 2, y, T.sofa);
    r.place(w - 3, y, T.table);
  }
  tables(r, 5, 7, w - 6, h - 4, T.table, false);
}

function hotel(r: Room): void {
  const { width: w, height: h } = r;
  // A red carpet from the door to the lobby.
  r.floor(r.spawn.x, 3, 1, h - 4, T.carpetRed);
  r.counter(3, 8, 4, T.receptionDesk);
  staff(r, 5, 3, "venue.receptionist");
  staff(r, 7, 3, "venue.receptionist");
  for (const x of [w - 5, w - 4, w - 3]) r.onWall(x, T.liftDoors, "Lift. Guests only. Haan, sab guests hi bolte hain.");
  // Guests checking in, bags beside them, and one waiting for the lift.
  guest(r, 5, 5, 4);
  if (r.rng.chance(0.6)) guest(r, 7, 5, 8);
  guest(r, w - 4, 2, w - 3);
  // Two sofa groups on rugs.
  for (const [x, y] of [
    [w - 7, 6],
    [3, h - 6],
  ] as const) {
    r.floor(x - 1, y - 1, 5, 3, T.rug);
    r.place(x, y, T.sofa);
    r.place(x + 1, y, T.table);
    r.place(x + 2, y, T.sofa);
  }
  for (let x = 2; x < w - 2; x += 5) r.place(x, 7, T.plantPot);
}

/** A hotel guest at (x, y) facing up, a suitcase at (bagX, y) if there is room for it. */
function guest(r: Room, x: number, y: number, bagX: number): void {
  if (!r.isFree(x, y)) return;
  r.npc(x, y, r.rng.pick(CUSTOMER_SPRITES), "venue.guest", false, { facing: "up" });
  if (r.isFree(bagX, y)) r.put(bagX, y, T.suitcase);
}

function bookstore(r: Room): void {
  const { width: w, height: h } = r;
  for (let x = 1; x < w - 1; x++) if (x % 4 !== 0) r.put(x, 1, T.bookshelf);
  for (let x = 2; x < w - 6; x += 3) for (let y = 3; y <= h - 5; y++) r.place(x, y, T.bookshelf);
  r.counter(w - 5, w - 2, 4);
  staff(r, w - 3, 3, "venue.bookseller");
  r.floor(w - 5, h - 5, 4, 2, T.rug);
  r.place(w - 4, h - 4, T.sofa);
  r.place(w - 3, h - 4, T.sofa);
}

function mall(r: Room): void {
  const { width: w, height: h } = r;
  // Mini shopfronts along the top wall: a wall row with an awning and a window.
  const awnings = [T.awningRed, T.awningBlue, T.awningGreen, T.awningYellow, T.cafeAwning];
  const lines = [
    "Sale! 70% off on things that were 140% marked up.",
    "Trial room queue: 25 minutes. Trial room: 2 minutes.",
    "New collection. Same as the old collection, new price tag.",
    "Phone covers, chargers, and a guy who fixes screens 'in 10 minutes'.",
    "Watches. Not smart ones. Just watches. Remember those?",
  ];
  for (let x = 1; x < w - 1; x++) {
    r.solid(x, 2, T.wallBlue);
    const shop = Math.floor((x - 1) / 4);
    r.put(x, 2, (x - 1) % 4 === 1 ? T.shopWindow : (awnings[shop % awnings.length] as number));
    r.sign(x, 2, lines[shop % lines.length] as string);
  }
  // An escalator in the middle of the atrium, with planters round it.
  const cx = Math.floor(w / 2) - 1;
  for (let y = 5; y <= 8; y++) {
    r.solid(cx, y, T.escalator);
    r.solid(cx + 1, y, T.escalator);
  }
  r.sign(cx, 8, "Escalator. Stand on the right. Nobody does.");
  r.sign(cx + 1, 8, "Escalator. Stand on the right. Nobody does.");
  r.place(cx - 1, 5, T.plantPot);
  r.place(cx + 2, 5, T.plantPot);
  // Benches and a small food court.
  for (const x of [3, w - 4]) r.place(x, 6, T.sofa);
  tables(r, 2, h - 6, cx - 2, h - 4, T.plasticTable, false);
  tables(r, cx + 4, h - 6, w - 3, h - 4, T.plasticTable, false);
  r.counter(w - 6, w - 3, 4, T.snackCounter);
  staff(r, w - 5, 3, "venue.cashier");
  queue(r, w - 5, 5, r.rng.int(1, 2));
}

function cinema(r: Room): void {
  const { width: w, height: h } = r;
  const mid = Math.floor(w / 2) - 1;
  // Left: the lobby with the snack counter. Right: the screen, behind a wall with a gap.
  r.counter(2, mid - 2, 4, T.snackCounter);
  staff(r, 3, 3, "venue.cashier");
  queue(r, 3, 5, r.rng.int(1, 3));
  menus(r, 1, mid - 2, "Combo: large popcorn + large Coke Rs 690. Movie ticket sold separately, sadly.");
  for (let x = mid + 1; x < w - 1; x++) {
    r.build[r.i(x, 1)] = T.cinemaScreen;
    r.sign(x, 1, "The screen. Please do not touch. Please do not record. Please do not narrate.");
  }
  for (let y = 2; y < h - 4; y++) if (y !== 4 && y !== 5) r.solid(mid, y, T.interiorWall);
  for (let y = 4; y < h - 4; y += 2)
    for (let x = mid + 2; x < w - 2; x++) if (x !== mid + 5) r.place(x, y, T.cinemaSeats);
  staff(r, mid - 1, 5, "venue.usher");
  r.floor(1, h - 4, mid, 2, T.marble);
}

function sweets(r: Room, menu: string, lineSetId: string): void {
  const { width: w } = r;
  for (let x = 1; x < w - 1; x++) r.put(x, 2, T.shelf);
  r.counter(2, w - 3, 4, T.displayCase);
  menus(r, 2, 4, menu);
  staff(r, 3, 3, lineSetId);
  staff(r, w - 4, 3, lineSetId);
  queue(r, 3, 5, r.rng.int(1, 2));
  tables(r, 2, 6, w - 3, r.height - 4, T.table, false);
}

function store(r: Room): void {
  const { width: w, height: h } = r;
  for (let x = 1; x < w - 1; x++) r.put(x, 1, T.shelf);
  for (let x = 2; x < w - 3; x += 3) for (let y = 3; y <= h - 5; y++) r.place(x, y, T.shelf);
  r.counter(w - 4, w - 2, h - 4);
  staff(r, w - 2, h - 5, "venue.shopkeeper");
}

function dhaba(r: Room): void {
  const { width: w, height: h } = r;
  r.put(1, 2, T.tandoor);
  r.put(2, 2, T.tandoor);
  r.counter(1, 5, 4);
  menus(r, 1, 3, MENU.dhaba);
  staff(r, 3, 3, "venue.dhaba-owner");
  tables(r, 2, 6, w - 3, h - 4, T.plasticTable, false);
  r.place(w - 2, 3, T.boxes);
}

/** The inside of an Outlet, laid out by its kind. */
function outletRoom(spec: OutletVenue): { room: Room; style: string; labels: VenueLabel[] } {
  const { outlet } = spec;
  const rng = seededRng(`venue:${spec.seed}:${outlet.name}`);
  const [w, h] = SIZES[outlet.kind];
  const r = new Room(w, h, rng.pick(FLOORS[outlet.kind]), rng);
  const menu = `${outlet.name}. ${MENU[outlet.kind]}`;
  switch (outlet.kind) {
    case "cafe":
      cafe(r, menu);
      break;
    case "qsr":
      qsr(r, menu);
      break;
    case "restaurant":
      restaurant(r);
      break;
    case "bar":
      bar(r);
      break;
    case "hotel":
      hotel(r);
      break;
    case "bookstore":
      bookstore(r);
      break;
    case "mall":
      mall(r);
      break;
    case "cinema":
      cinema(r);
      break;
    case "sweets":
    case "bakery":
      sweets(r, menu, STAFF[outlet.kind]);
      break;
    case "store":
      store(r);
      break;
    case "dhaba":
      dhaba(r);
      break;
  }
  plants(r);
  const people = outlet.kind === "mall" ? ["venue.shopper", "venue.customer"] : ["venue.customer"];
  // Seated diners and queues fill most rooms already; a few more walk about.
  crowd(r, rng.int(1, outlet.kind === "mall" || outlet.kind === "hotel" ? 5 : 3), people);
  return { room: r, style: outlet.kind, labels: [] };
}

// ---- Offices ----

const SIGNATURE: Record<string, OfficeStyle> = {
  toggle: "startup",
  macrosoft: "cubicles",
  infosus: "training",
  zomatoe: "startup",
  delight: "consulting",
};

/** The office layout for a tower: the Company's signature, or one picked by the tower's name. */
export function officeStyle(spec: OfficeVenue): OfficeStyle {
  const signature = spec.company ? SIGNATURE[spec.company] : undefined;
  if (signature) return signature;
  return seededRng(`office-style:${spec.label}`).pick(["open", "cubicles", "pods", "open", "pods"] as OfficeStyle[]);
}

/** The building an office tower is in. */
export function themeOf(spec: OfficeVenue): OfficeTheme {
  return officeTheme({ hubId: spec.hub, cityId: spec.city, companyId: spec.company });
}

/**
 * The work floor for a building: an IT park is all cubicles, a startup loft is a startup, a
 * heritage floor rows of old desks; a glass tower lays out the Company's way (or the tower's).
 */
function workStyleFor(theme: OfficeTheme, style: OfficeStyle): OfficeStyle | "heritage" {
  if (theme === "itpark") return "cubicles";
  if (theme === "startup") return "startup";
  if (theme === "heritage") return "heritage";
  return style;
}

/** Office floor plan, top to bottom (rows on a 26-row floor). */
const OFFICE_HEIGHT = 26;
/** Glass rooms along the windows: rows 2-5 inside, glass on row 6. */
const ROOMS_GLASS_ROW = 6;
/** The main aisle under the rooms, and the one above the lobby. */
const TOP_AISLE = 7;
const WORK_TOP = 8;
const WORK_BOTTOM = 16;
const BOTTOM_AISLE = 17;
/** Lobby, pantry, washrooms and cafeteria: rows 18 to 24. */
const SERVICE_TOP = 18;

type RowKind = "chairDown" | "desk" | "chairUp" | "partition" | "aisle";
type WorkFloor = { rows: RowKind[]; cluster: number; gap: number; seated: number; desk?: number };

/** A heritage floor: rows of old teak desks, wide apart under the high ceiling. */
const HERITAGE_WORK: WorkFloor = {
  rows: ["desk", "chairUp", "aisle", "desk", "chairUp", "aisle", "desk", "chairUp", "aisle"],
  cluster: 3,
  gap: 3,
  seated: 0.5,
  desk: T.oldDesk,
};

/** How each style fills the work floor (rows 8-16): benches, cubicles, pods or training rows. */
const WORK: Record<OfficeStyle, WorkFloor> = {
  open: {
    rows: ["chairDown", "desk", "desk", "chairUp", "aisle", "chairDown", "desk", "desk", "chairUp"],
    cluster: 5,
    gap: 2,
    seated: 0.45,
  },
  startup: {
    rows: ["chairDown", "desk", "desk", "chairUp", "aisle", "chairDown", "desk", "desk", "chairUp"],
    cluster: 4,
    gap: 2,
    seated: 0.4,
  },
  consulting: {
    rows: ["chairDown", "desk", "desk", "chairUp", "aisle", "chairDown", "desk", "desk", "chairUp"],
    cluster: 3,
    gap: 3,
    seated: 0.35,
  },
  pods: {
    rows: ["chairDown", "desk", "desk", "chairUp", "aisle", "chairDown", "desk", "desk", "chairUp"],
    cluster: 2,
    gap: 2,
    seated: 0.55,
  },
  cubicles: {
    rows: ["partition", "desk", "chairUp", "aisle", "partition", "desk", "chairUp", "aisle", "aisle"],
    cluster: 5,
    gap: 1,
    seated: 0.6,
  },
  training: {
    rows: ["desk", "chairUp", "aisle", "desk", "chairUp", "aisle", "desk", "chairUp", "aisle"],
    cluster: 6,
    gap: 2,
    seated: 0.65,
  },
};

type TopRoomKind = "meeting" | "cabin" | "server" | "training";
const TOP_ROOM_WIDTH: Record<TopRoomKind, number> = { meeting: 7, cabin: 4, server: 4, training: 11 };

/** The glass rooms along the windows, left to right, until the floor runs out (plus a server room). */
const TOP_ROOMS: Record<OfficeStyle, TopRoomKind[]> = {
  open: ["cabin", "meeting", "cabin", "meeting", "cabin", "meeting"],
  cubicles: ["cabin", "cabin", "meeting", "meeting", "cabin", "cabin"],
  pods: ["meeting", "cabin", "meeting", "cabin", "meeting"],
  training: ["training", "meeting", "cabin", "cabin"],
  startup: ["meeting", "meeting", "cabin", "meeting"],
  consulting: ["meeting", "meeting", "cabin", "meeting", "cabin", "meeting"],
};

/** Base floor (aisles) and the carpets that mark out each desk cluster. */
const OFFICE_FLOORS: Record<OfficeStyle, { base: number[]; carpets: number[] }> = {
  open: { base: [T.concrete, T.carpetGrey], carpets: [T.carpetBlue, OFFICE_CARPET, T.carpetGreen] },
  cubicles: { base: [T.carpetGrey], carpets: [T.carpetBlue] },
  pods: { base: [T.floorWood, T.concrete], carpets: [T.carpetGreen, T.carpetBlue, T.carpetGrey] },
  training: { base: [T.carpetGrey], carpets: [OFFICE_CARPET] },
  startup: { base: [T.concrete], carpets: [T.carpetOrange, T.carpetGreen, T.carpetBlue] },
  consulting: { base: [T.marble], carpets: [T.carpetGrey] },
};

/** Each building's floor, where it has its own: terrazzo under old desks, an IT park's grey carpet. */
const THEME_FLOORS: Partial<Record<OfficeTheme, { base: number[]; carpets: number[] }>> = {
  heritage: { base: [T.terrazzo], carpets: [T.floorWood] },
  itpark: { base: [T.carpetGrey], carpets: [T.carpetBlue, OFFICE_CARPET] },
  startup: { base: [T.concrete], carpets: [T.carpetOrange, T.carpetGreen, T.carpetBlue] },
};

/** Signature floors: Zomatoe's red, Toggle's warm wood under bright carpets. */
const COMPANY_FLOORS: Record<string, { base: number; carpets?: number[] }> = {
  zomatoe: { base: T.concrete, carpets: [T.carpetRed, T.carpetGrey] },
  toggle: { base: T.floorWood, carpets: [T.carpetOrange, T.carpetGreen, T.carpetBlue] },
};

/** Meeting rooms are named after monuments, like every office in Gurgaon. */
const ROOM_NAMES = [
  "Taj",
  "Qutub",
  "Lotus",
  "Red Fort",
  "Hampi",
  "Konark",
  "Charminar",
  "Gateway",
  "Humayun",
  "Lodhi",
  "Purana Qila",
  "Hawa Mahal",
  "Ajanta",
  "Ellora",
  "Jantar Mantar",
  "Sanchi",
];

const CABIN_TITLES = ["VP Delivery", "AVP", "Director", "Sr. Manager", "Head of Ops", "Delivery Head", "Account Head"];

const ROOM_LINES = [
  "Booked 9 to 7 for a 'quick sync'.",
  "Booked by someone who left the company in 2022.",
  "Projector works. Cable doesn't. HDMI se lekar USB-C tak, sab gayab.",
  "On the door: 'Meeting in progress. Do not disturb. Do not knock. Do not breathe.'",
];

const WHITEBOARD = [
  "Whiteboard: 'Q3 goals: 1. Synergy. 2. Bandwidth. 3. Circle back.' Someone drew a cat.",
  "Whiteboard: 'DO NOT ERASE' (written in 2021).",
  "Whiteboard: a flowchart that ends in 'profit?' with three question marks.",
  "Whiteboard: 'Lunch order: 4 paneer, 2 chicken, 1 Rahul who is \"not hungry\".'",
];

/** A name over a glass wall or on the reception's brand wall, drawn by the scene. */
export type VenueLabel = { x: number; y: number; w: number; text: string; tone: "glass" | "brand" };

/** Someone sitting on a chair at (x, y), facing `facing`; the chair stays walkable under them. */
function seat(r: Room, x: number, y: number, lineSetId: string, facing: "up" | "down" | "left" | "right"): void {
  r.put(x, y, T.officeChair, false);
  r.npc(x, y, r.rng.pick(STAFF_SPRITES), lineSetId, false, { facing, seated: true });
}

/** A chair at (x, y): someone in it with chance `p`, else an empty chair in the way. */
function chair(r: Room, x: number, y: number, p: number, lineSetId: string, facing: "up" | "down"): void {
  if (r.rng.chance(p)) seat(r, x, y, lineSetId, facing);
  else r.put(x, y, T.officeChair);
}

/** One glass room along the windows: cols x0..x1 (x1 is its glass side), rows 2-6. */
function topRoom(r: Room, x0: number, x1: number, kind: TopRoomKind, name: string, labels: VenueLabel[]): void {
  const lastCol = r.width - 2;
  const wallTile = kind === "server" ? T.interiorWall : T.glassWall;
  if (x1 < lastCol) for (let y = 2; y <= ROOMS_GLASS_ROW; y++) r.solid(x1, y, wallTile);
  const ix1 = x1 < lastCol ? x1 - 1 : x1;
  const mid = x0 + Math.floor((ix1 - x0) / 2);
  // Meeting rooms open at the side so the table runs the length of the room.
  const door = kind === "meeting" ? x0 : mid;
  for (let x = x0; x <= x1; x++) if (x !== door) r.solid(x, ROOMS_GLASS_ROW, wallTile);
  r.reserve(door, ROOMS_GLASS_ROW - 1);
  r.reserve(door, ROOMS_GLASS_ROW + 1);
  if (kind === "server") {
    r.floor(x0, 2, ix1 - x0 + 1, 4, T.concrete);
    r.solid(door, ROOMS_GLASS_ROW, T.interiorWall);
    r.put(door, ROOMS_GLASS_ROW, T.serverDoor);
    r.sign(
      door,
      ROOMS_GLASS_ROW,
      "Server Room. Authorised personnel only. AC set to 16°C: the coldest place in the city.",
    );
    for (let x = x0; x <= ix1; x++) for (const y of [2, 4]) r.put(x, y, T.serverRack);
    labels.push({ x: x0, y: ROOMS_GLASS_ROW, w: ix1 - x0 + 1, text: "Server Room", tone: "glass" });
    return;
  }
  r.put(door, ROOMS_GLASS_ROW, T.glassDoorIn, false);
  labels.push({ x: x0, y: ROOMS_GLASS_ROW, w: ix1 - x0 + 1, text: name, tone: "glass" });
  for (let x = x0; x <= x1; x++) if (x !== door) r.sign(x, ROOMS_GLASS_ROW, `${name}. ${r.rng.pick(ROOM_LINES)}`);
  if (kind === "cabin") {
    r.floor(x0, 2, ix1 - x0 + 1, 4, T.floorWood);
    r.put(mid, 3, T.managerDesk);
    if (r.rng.chance(0.75)) seat(r, mid, 2, "office.manager", "down");
    else r.put(mid, 2, T.officeChair);
    r.put(x0, 2, T.plantPot);
    if (ix1 > mid) r.put(ix1, 5, T.shelf);
    return;
  }
  if (kind === "meeting") {
    r.floor(x0, 2, ix1 - x0 + 1, 4, T.carpetGrey);
    r.onWall(mid, T.wallTv, `${name}'s screen: 'Waiting for the host to start this meeting.'`);
    if (ix1 > mid + 1) r.onWall(ix1, T.whiteboard, r.rng.pick(WHITEBOARD));
    const busy = r.rng.chance(0.5);
    for (let x = x0 + 1; x <= ix1 - 1; x++) {
      r.put(x, 4, T.confTable);
      chair(r, x, 3, busy ? 0.6 : 0, "office.meeting", "down");
      chair(r, x, 5, busy ? 0.5 : 0, "office.meeting", "up");
    }
    return;
  }
  // A training room: rows of trainees facing the whiteboards, the trainer at the front.
  r.floor(x0, 2, ix1 - x0 + 1, 4, OFFICE_CARPET);
  for (let x = x0 + 1; x <= ix1 - 1; x += 3) r.onWall(x, T.whiteboard, "Training day 47: 'What is Java?' Again.");
  r.npc(mid, 2, NPC_SPRITES.uncle, "office.trainer", false, { facing: "down" });
  for (let x = x0 + 1; x <= ix1 - 1; x++) {
    if (x === mid) continue;
    r.put(x, 3, T.workstation);
    chair(r, x, 4, 0.7, "office.intern", "up");
  }
}

/** The work floor: clusters of desks on carpet, chairs round them, aisles between. */
function workFloor(r: Room, work: WorkFloor, carpets: number[], standing = false): void {
  const { rows, cluster, gap } = work;
  let zone = 0;
  // As many clusters as fit, centred, so the aisles at both ends match.
  const room = r.width - 4;
  const count = Math.floor((room + gap) / (cluster + gap));
  const start = 2 + Math.floor((room - (count * cluster + (count - 1) * gap)) / 2);
  for (let x = start; x + cluster - 1 <= r.width - 3; x += cluster + gap) {
    const carpet = carpets[zone % carpets.length] as number;
    // In a glass tower the first cluster is standing desks: people stand where chairs would be.
    const stand = standing && zone === 0;
    zone++;
    // Each run of non-aisle rows is one block of desks on its own carpet.
    for (let i = 0; i < rows.length; i++) {
      if (rows[i] === "aisle" || (i > 0 && rows[i - 1] !== "aisle")) continue;
      let end = i;
      while (end + 1 < rows.length && rows[end + 1] !== "aisle") end++;
      r.floor(x, WORK_TOP + i, cluster, end - i + 1, carpet);
    }
    for (let i = 0; i < rows.length; i++) {
      const y = WORK_TOP + i;
      for (let xx = x; xx < x + cluster; xx++) {
        switch (rows[i]) {
          case "desk":
            if (stand) {
              r.put(xx, y, T.standingDesk);
              r.sign(xx, y, r.rng.pick(STANDING_LINES));
              break;
            }
            r.put(xx, y, work.desk ?? (r.rng.chance(0.3) ? T.workstationMug : T.workstation));
            r.sign(xx, y, r.rng.pick(work.desk === T.oldDesk ? OLD_DESK_LINES : DESK_LINES));
            break;
          case "partition":
            r.put(xx, y, T.cubicle);
            break;
          case "chairDown":
          case "chairUp": {
            const facing = rows[i] === "chairDown" ? "down" : "up";
            if (!stand) chair(r, xx, y, work.seated, "office.employee", facing);
            else if (r.rng.chance(0.5)) r.npc(xx, y, r.rng.pick(STAFF_SPRITES), "office.employee", false, { facing });
            break;
          }
          default:
            break;
        }
      }
    }
  }
}

const STANDING_LINES = [
  "Standing desk. Raised once, in 2023, for a LinkedIn photo.",
  "Standing desk: 'Sitting is the new smoking.' Its owner is sitting on the floor.",
  "A standing desk with a balance board. Nobody is balancing.",
];

const OLD_DESK_LINES = [
  "Teak desk older than the company. A brass bell for the peon, a green blotter, a Rotomac pen.",
  "Old desk with a glass top. Under the glass: a 1998 calendar and a photo of Sai Baba.",
  "Files tied with red tape. Literally red tape.",
];

const DESK_LINES = [
  "A sticky note on the monitor: 'Password: ********'. Helpful.",
  "Desk: two monitors, one plant (plastic), one cup of chai (cold).",
  "On the screen: Jira. Behind Jira: cricket score. Behind that: Naukri.",
  "A desk calendar still on March. Of last year.",
  "Laptop stickers: 'It works on my machine', 'Chai > Coffee', a startup that shut down.",
];

/** Reception: brand wall, receptionist, visitor sofa, guard, glass partition with a door to the floor. */
function lobby(r: Room, label: string, labels: VenueLabel[]): GridTile {
  const cx = r.spawn.x;
  const bottom = r.height - 2;
  r.floor(cx - 4, SERVICE_TOP, 9, bottom - SERVICE_TOP + 1, T.marble);
  for (let y = SERVICE_TOP; y <= bottom; y++) {
    r.solid(cx - 5, y, T.glassWall);
    r.solid(cx + 5, y, T.glassWall);
  }
  for (let x = cx - 4; x <= cx + 4; x++) if (x !== cx) r.solid(x, SERVICE_TOP, T.glassWall);
  r.put(cx, SERVICE_TOP, T.glassDoorIn, false);
  r.reserve(cx, SERVICE_TOP - 1);
  for (let y = SERVICE_TOP + 1; y < bottom; y++) r.reserve(cx, y);
  r.put(cx - 1, SERVICE_TOP + 1, T.turnstile);
  r.sign(cx - 1, SERVICE_TOP + 1, "Access gate. Tap your card. Tap again. Ask the guard. The guard asks you to tap.");
  // The Company's name on a dark wall behind the receptionist.
  for (let x = cx + 1; x <= cx + 3; x++) {
    r.solid(x, SERVICE_TOP, T.brandWall);
    r.put(x, SERVICE_TOP + 2, T.receptionDesk);
    r.sign(x, SERVICE_TOP + 2, `${label}. Reception. Sign the register. Yes, with the pen on a string.`);
  }
  labels.push({ x: cx + 1, y: SERVICE_TOP, w: 3, text: label, tone: "brand" });
  r.npc(cx + 2, SERVICE_TOP + 1, NPC_SPRITES.officeWoman, "venue.receptionist", false, { facing: "down" });
  // Visitors wait on the sofa: today, an interview candidate.
  r.put(cx - 4, SERVICE_TOP + 3, T.visitorSofa);
  r.put(cx - 3, SERVICE_TOP + 3, T.visitorSofa, false);
  r.npc(cx - 3, SERVICE_TOP + 3, NPC_SPRITES.student, "office.candidate", false, { facing: "down", seated: true });
  r.put(cx - 2, SERVICE_TOP + 3, T.table);
  // The biometric machine everyone punches in at, inside the gate.
  const punch = { x: cx - 4, y: SERVICE_TOP + 1 };
  r.put(punch.x, punch.y, T.biometric);
  r.sign(punch.x, punch.y, "Biometric attendance. 'Please place your finger again.' (x4)");
  r.put(cx + 4, SERVICE_TOP + 1, T.plantPot);
  r.put(cx + 4, SERVICE_TOP + 4, T.waterCooler);
  r.place(cx + 4, SERVICE_TOP + 3, T.fireExtinguisher);
  r.sign(cx + 4, SERVICE_TOP + 3, "Fire extinguisher. Last checked: 'Q3'. Which Q3, nobody knows.");
  r.npc(cx - 1, bottom - 1, NPC_SPRITES.guard, "office.security-guard", false);
  return punch;
}

/** Each building's pantry, left to right along the aisle, and what the sign says. */
const PANTRIES: Record<OfficeTheme, { tiles: number[]; line: string }> = {
  glass: {
    tiles: [T.coffeeMachine, T.pantry, T.chaiCounter, T.waterCooler],
    line: "Pantry. Bean-to-cup coffee machine with 14 buttons, all of them make the same latte. Chai: one button, always out.",
  },
  itpark: {
    tiles: [T.chaiVending, T.chaiCounter, T.pantry, T.waterCooler],
    line: "Pantry. The vending machine's chai: sweet, hot, ₹0. The best thing about Sector 62.",
  },
  heritage: {
    tiles: [T.chaiCounter, T.pantry, T.waterCooler, T.shelf],
    line: "Pantry. Ramu kaka's brass kettle has made chai here since before the internet.",
  },
  startup: {
    tiles: [T.coffeeMachine, T.chaiCounter, T.pantry, T.waterCooler],
    line: "Pantry. Pour-over coffee, masala chai, kombucha on tap. Ping-pong balls in the fruit bowl.",
  },
};

/**
 * Bottom left: the pantry along the aisle with the chai point in front of it (a stool at the
 * counter for the office buddy, chairs either side), the washrooms in the corner and a printer.
 */
function pantryCorner(
  r: Room,
  style: OfficeStyle,
  theme: OfficeTheme,
): { pantry: GridTile[]; seats: GridTile[]; table: GridTile } {
  const right = r.spawn.x - 6;
  const { tiles, line } = PANTRIES[theme];
  const pantry: GridTile[] = [];
  tiles.forEach((tile, i) => {
    if (1 + i > right) return;
    r.put(1 + i, SERVICE_TOP, tile);
    r.sign(1 + i, SERVICE_TOP, line);
    pantry.push({ x: 1 + i, y: SERVICE_TOP });
  });
  // The chai point: friends sit on these, facing the room.
  const row = SERVICE_TOP + 1;
  const seats = [
    { x: 2, y: row },
    { x: 1, y: row },
    { x: 3, y: row },
  ];
  r.put(2, row, T.addaStool, false);
  r.put(1, row, T.addaChair, false);
  r.put(3, row, T.addaChair, false);
  for (const seat of seats) r.reserve(seat.x, seat.y);
  // The pantry table, where a birthday cake or Diwali mithai turns up.
  const table = { x: 4, y: row };
  r.put(table.x, table.y, T.table);
  r.sign(table.x, table.y, "Pantry table. Crumbs from a cake nobody admits to finishing.");
  // Washrooms: a block of wall with two doors.
  for (let y = SERVICE_TOP + 3; y <= r.height - 2; y++) for (let x = 1; x <= 5; x++) r.solid(x, y, T.interiorWall);
  r.put(2, SERVICE_TOP + 3, T.washroomDoor);
  r.sign(2, SERVICE_TOP + 3, "Washroom (Gents). 'Please flush.' Below it, in marker: 'Please.'");
  r.put(4, SERVICE_TOP + 3, T.washroomDoor);
  r.sign(4, SERVICE_TOP + 3, "Washroom (Ladies). The only queue in the office that moves faster than Jira.");
  // Printer corner, or for consultants an archive of files nobody opens.
  const archive = style === "consulting" || theme === "heritage";
  const corner = archive ? [T.shelf, T.boxes, T.shelf, T.boxes] : [T.printer, T.shelf, T.boxes];
  corner.forEach((tile, i) => {
    const x = 7 + i;
    if (x >= right) return;
    r.put(x, SERVICE_TOP + 3, tile);
    r.sign(
      x,
      SERVICE_TOP + 3,
      archive
        ? "Archives: 40 binders labelled 'Final', 'Final 2', 'Final FINAL'."
        : "Printer corner. Status: 'Paper jam'. Status since 2019: 'Paper jam'.",
    );
  });
  return { pantry, seats, table };
}

/** Bottom right: the cafeteria, a canteen counter with tables, games for the startups. */
function cafeteria(r: Room, style: OfficeStyle, theme: OfficeTheme): void {
  const left = r.spawn.x + 6;
  const right = r.width - 2;
  if (right - left < 4) return;
  if (theme === "heritage") {
    balcony(r, left, right);
    return;
  }
  r.floor(left, SERVICE_TOP, right - left + 1, r.height - 2 - SERVICE_TOP + 1, T.floorChecker);
  const kitchen = left + 1;
  r.put(kitchen, SERVICE_TOP, T.coffeeMachine);
  r.npc(kitchen + 1, SERVICE_TOP, NPC_SPRITES.uncle, "office.canteen", false, { facing: "down" });
  r.put(kitchen + 2, SERVICE_TOP, T.chaiCounter);
  r.put(kitchen + 3, SERVICE_TOP, T.tandoor);
  for (let x = kitchen; x <= kitchen + 3; x++) {
    r.put(x, SERVICE_TOP + 1, T.counter);
    r.sign(x, SERVICE_TOP + 1, "Cafeteria. Today: rajma-chawal. Tomorrow: chawal-rajma.");
  }
  // Tables with people having lunch beside them (a startup has one row, and ping-pong).
  const tableRows = theme === "startup" ? [SERVICE_TOP + 3] : [SERVICE_TOP + 3, SERVICE_TOP + 5];
  if (theme === "startup") gameCorner(r, left);
  for (const y of tableRows)
    for (let x = left + 1; x <= right - 1; x += 3) {
      r.put(x, y, T.cafeteriaTable);
      if (x + 1 <= right && r.rng.chance(0.4)) {
        const who = r.rng.pick(["office.employee", "office.intern", "office.hr"]);
        r.npc(x + 1, y, r.rng.pick(STAFF_SPRITES), who, false, { facing: "left" });
      }
    }
  if (style === "startup") {
    r.put(right, SERVICE_TOP + 1, T.foosball);
    r.sign(right, SERVICE_TOP + 1, "Foosball table. Used more than the Jira board.");
    r.put(right, SERVICE_TOP + 2, T.beanBag);
  } else r.put(right, SERVICE_TOP + 1, T.plantPot);
}

/** A startup's lunch corner: a ping-pong table with bean bags round it. */
function gameCorner(r: Room, left: number): void {
  const y = SERVICE_TOP + 5;
  r.put(left + 1, y, T.pingPongLeft);
  r.put(left + 2, y, T.pingPongRight);
  for (const x of [left + 1, left + 2])
    r.sign(x, y, "Ping-pong table. Sprint planning happens here. So do the actual decisions.");
  for (const x of [left + 4, left + 5]) if (r.place(x, y, T.beanBag)) r.sign(x, y, "Bean bag. Swallows laptops.");
}

/**
 * A Connaught Place office's best room: a balcony over the colonnade, with Ramu kaka's chai
 * counter, a few tables, the railing and the white pillars of the Inner Circle beyond.
 */
function balcony(r: Room, left: number, right: number): void {
  const bottom = r.height - 2;
  r.floor(left, SERVICE_TOP, right - left + 1, bottom - SERVICE_TOP + 1, T.marble);
  r.put(left + 1, SERVICE_TOP, T.chaiCounter);
  r.npc(left + 2, SERVICE_TOP, NPC_SPRITES.uncle, "office.canteen", false, { facing: "down" });
  r.put(left + 3, SERVICE_TOP, T.counter);
  for (let x = left + 1; x <= left + 3; x++) r.put(x, SERVICE_TOP + 1, T.counter);
  for (let x = left + 1; x <= left + 3; x++)
    r.sign(x, SERVICE_TOP + 1, "Ramu kaka's counter. Chai ₹10, bread pakora ₹20. Prices last revised in 2009.");
  for (let x = left + 1; x <= right - 1; x += 3) {
    r.put(x, SERVICE_TOP + 3, T.cafeteriaTable);
    if (r.rng.chance(0.4))
      r.npc(x + 1, SERVICE_TOP + 3, r.rng.pick(STAFF_SPRITES), "office.employee", false, { facing: "left" });
  }
  // The railing, and past it the colonnade on the outer wall.
  for (let x = left; x <= right; x++) {
    r.put(x, bottom, T.balconyRailing);
    r.sign(
      x,
      bottom,
      "Balcony. Below, the white colonnade of the Inner Circle; pigeons, a shoe-shine stall, Delhi going round.",
    );
    r.solid(x, r.height - 1, T.colonnadeView);
  }
}

function officeRoom(spec: OfficeVenue): { room: Room; style: string; labels: VenueLabel[]; office: OfficeSpots } {
  const theme = themeOf(spec);
  const style = officeStyle(spec);
  const workStyle = workStyleFor(theme, style);
  const rng = seededRng(`office:${spec.label}`);
  const w = rng.int(16, 18) * 2;
  const floors = THEME_FLOORS[theme] ?? OFFICE_FLOORS[style];
  const signature = spec.company ? COMPANY_FLOORS[spec.company] : undefined;
  const r = new Room(w, OFFICE_HEIGHT, signature?.base ?? rng.pick(floors.base), rng);
  const labels: VenueLabel[] = [];
  // The kept-clear row inside the exit only matters in the lobby; the corners are furnished.
  for (let x = 1; x < w - 1; x++) if (Math.abs(x - r.spawn.x) > 4) r.reserved[r.i(x, r.height - 2)] = false;

  // Glass rooms along the windows.
  const names = rng.shuffle([...ROOM_NAMES]);
  let x = 1;
  let n = 0;
  // A Company's floor is always laid out its way; other towers shuffle their rooms.
  // The server room always makes it in, third from the left.
  const rooms = spec.company ? [...TOP_ROOMS[style]] : rng.shuffle(TOP_ROOMS[style]);
  rooms.splice(2, 0, "server");
  for (const kind of rooms) {
    const rw = TOP_ROOM_WIDTH[kind];
    if (x + rw - 1 > w - 2) break;
    const x1 = x + rw - 1 === w - 3 ? w - 2 : x + rw - 1;
    const name = kind === "cabin" ? `Cabin: ${rng.pick(CABIN_TITLES)}` : (names[n++] ?? "Meeting Room");
    topRoom(r, x, x1, kind, name, labels);
    x = x1 + 1;
  }
  // Whatever is left of the window wall: a printer and a notice board in an open corner.
  if (x <= w - 2) {
    r.place(w - 2, 2, T.printer);
    r.sign(w - 2, 2, "Printer. Status: 'Paper jam'. Status since 2019: 'Paper jam'.");
    if (x <= w - 3)
      r.onWall(
        w - 3,
        T.noticeBoard,
        "Notice board: 'Potluck Friday!', 'Lost: one stapler', 'POSH training mandatory'.",
      );
  }
  // Windows along the top wall, with a pillar every fourth tile.
  // A heritage floor has tall arched windows; a startup loft's brick pillars carry neon.
  const window = theme === "heritage" ? T.archWindow : T.officeWindow;
  for (let wx = 1; wx < w - 1; wx++) {
    if (r.deco[r.i(wx, 1)] !== EMPTY) continue;
    if (wx % 4 !== 0) r.put(wx, 1, window);
    else if (theme === "startup")
      r.onWall(wx, T.neonBrick, "Neon on brick: 'HUSTLE'. The H flickers. So does the team.");
  }
  if (theme === "heritage")
    r.sign(
      Math.floor(w / 2) - 4,
      1,
      "Arched windows, ceiling fans 14 feet up, walls a metre thick. Built in the 1930s; the AC arrived in 2004.",
    );
  for (let wx = 1; wx < w - 1; wx++) r.reserve(wx, TOP_AISLE);

  // A Company's own carpets go wherever it is, except under a heritage floor's teak desks.
  const carpets = theme === "heritage" ? floors.carpets : (signature?.carpets ?? floors.carpets);
  workFloor(r, workStyle === "heritage" ? HERITAGE_WORK : WORK[workStyle], carpets, theme === "glass");
  for (let wx = 1; wx < w - 1; wx++) r.reserve(wx, BOTTOM_AISLE);
  // Plants at the ends of the work floor.
  for (const [px, py] of [
    [1, WORK_TOP],
    [w - 2, WORK_TOP],
    [1, WORK_BOTTOM],
    [w - 2, WORK_BOTTOM],
  ] as const)
    r.place(px, py, T.plantPot);

  const punch = lobby(r, spec.label, labels);
  const chai = pantryCorner(r, style, theme);
  cafeteria(r, style, theme);
  const desk = spec.company ? myDesk(r) : null;
  if (spec.company === "zomatoe")
    r.onWall(3, T.noticeBoard, "Poster: 'Order kiya? Order karo.' Next to it: 'Desk pe khaana mana hai.'");
  // A few people walking about between meetings.
  crowd(r, rng.int(3, 5), ["office.intern", "office.manager", "office.hr", "office.intern"], STAFF_SPRITES);
  const office: OfficeSpots = {
    theme,
    punch,
    friendSeats: chai.seats,
    pantry: chai.pantry,
    eventTable: chai.table,
    desk,
  };
  return { room: r, style, labels, office };
}

const DESKS: ReadonlySet<number> = new Set([T.workstation, T.workstationMug, T.oldDesk, T.standingDesk]);

/**
 * The Player's own desk in their Company's tower: the work-floor desk nearest the lobby that can
 * be walked up to from the side, swapped for one with a name plate.
 */
function myDesk(r: Room): GridTile | null {
  const reach = reachableFrom(r, r.spawn);
  let best: GridTile | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let y = WORK_TOP; y <= WORK_BOTTOM; y++)
    for (let x = 1; x < r.width - 1; x++) {
      if (!DESKS.has(r.deco[r.i(x, y)] as number)) continue;
      if (!reach.has(r.i(x - 1, y)) && !reach.has(r.i(x + 1, y))) continue;
      const distance = Math.abs(x - r.spawn.x) + Math.abs(y - r.spawn.y);
      if (distance < bestDistance) {
        best = { x, y };
        bestDistance = distance;
      }
    }
  if (!best) return null;
  r.put(best.x, best.y, T.myDesk);
  const k = r.signs.findIndex((sign) => sign.tile.x === best.x && sign.tile.y === best.y);
  if (k >= 0) r.signs.splice(k, 1);
  r.sign(best.x, best.y, "Your desk. Your name plate, your mug, your plant (alive, for now).");
  return best;
}

/** A generated interior. Same spec, same room. */
export function generateVenue(spec: OutletVenue | OfficeVenue): Venue {
  if (spec.kind === "office") {
    const { room, style, labels, office } = officeRoom(spec);
    return { ...roomVenue(room, spec.label, style, labels, welcome(spec)), office };
  }
  const { room: r, style, labels } = outletRoom(spec);
  return roomVenue(r, spec.outlet.name, style, labels, welcome(spec));
}

/**
 * A finished room as a Venue: the name plaque centred on the top wall (its tiles readable,
 * saying `welcomeLine`), and everything the room holds.
 */
export function roomVenue(
  r: Room,
  title: string,
  style: string,
  labels: VenueLabel[],
  welcomeLine = "Welcome! Bill counter pe banega.",
): Venue {
  const pw = Math.min(6, Math.max(3, Math.ceil(title.length / 3)));
  const plaque: Plaque = { x: Math.floor((r.width - pw) / 2), y: 0, w: pw };
  for (let x = plaque.x; x < plaque.x + pw; x++) {
    r.deco[r.i(x, 0)] = T.plaque;
    r.sign(x, 1, r.signs.some((s) => s.tile.x === x && s.tile.y === 1) ? NO_SIGN : `${title}. ${welcomeLine}`);
  }
  return {
    width: r.width,
    height: r.height,
    ground: r.ground,
    build: r.build,
    deco: r.deco,
    collide: r.collide,
    buildings: [],
    doors: r.doors,
    npcs: r.npcs,
    signs: r.signs,
    spawn: r.spawn,
    title,
    plaque,
    labels,
    style,
  };
}

function welcome(spec: OutletVenue | OfficeVenue): string {
  return spec.kind === "office"
    ? "Visitors please wait at reception. For 40 minutes."
    : "Welcome! Wi-Fi: ask the staff. Washroom: also ask.";
}
