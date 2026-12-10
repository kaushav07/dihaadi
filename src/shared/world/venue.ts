import type { Outlet, OutletKind } from "../schema/world";
import { EMPTY, type GridTile, type StreetDoor, type StreetNpc, type StreetSign, type WalkMap } from "./neighbourhood";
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
  /** Which layout was used, for tests and notes ("cafe", "cubicles"...). */
  style: string;
};

/** The inside of an Outlet. `seed` is unique per place and Outlet, for example "hub:cyber-city:3". */
export type OutletVenue = { kind: "outlet"; outlet: Outlet; seed: string };
/** An office tower. `company` is the parody Company's id when the tower is theirs. */
export type OfficeVenue = { kind: "office"; label: string; company?: string };

/** The office layouts. The five Companies have their own; other towers get one by seed. */
export type OfficeStyle = "open" | "cubicles" | "pods" | "training" | "startup" | "consulting";

const STAFF_SPRITES = [NPC_SPRITES.officeGuy, NPC_SPRITES.officeWoman, NPC_SPRITES.student];
const CUSTOMER_SPRITES = [NPC_SPRITES.officeGuy, NPC_SPRITES.officeWoman, NPC_SPRITES.student, NPC_SPRITES.aunty];
const NO_SIGN = "";
/** Indoor tiles from the Tiled rooms' part of the tileset. */
const DESK_LAPTOP = 7;
const OFFICE_CARPET = 8;

/** A room under construction: walls round the edge, an exit in the middle of the bottom wall. */
class Room {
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

  npc(x: number, y: number, sprite: number, lineSetId: string, wander: boolean): void {
    this.npcs.push({ tile: { x, y }, sprite, lineSetId, wander });
    this.reserve(x, y);
  }

  /** A counter from `x0` to `x1` on row `y`, staff standing on the row above it. */
  counter(x0: number, x1: number, y: number, tile: number = T.counter): void {
    for (let x = x0; x <= x1; x++) this.put(x, y, tile);
  }
}

/** Rows of tables with a chair beside each, leaving an aisle every other row and column. */
function tables(r: Room, x0: number, y0: number, x1: number, y1: number, table: number, chairs: boolean): void {
  for (let y = y0; y <= y1; y += 2)
    for (let x = x0; x + (chairs ? 1 : 0) <= x1; x += chairs ? 4 : 3) {
      if (chairs) {
        if (!r.isFree(x, y) || !r.isFree(x + 1, y)) continue;
        r.put(x, y, T.chair);
        r.put(x + 1, y, table);
        if (x + 2 <= x1 && r.rng.chance(0.6)) r.place(x + 2, y, T.chair);
      } else r.place(x, y, table);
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
  for (let x = 2; x <= w - 3; x += 2) r.place(x, 4, T.barStool);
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
  for (const x of [w - 5, w - 4, w - 3]) r.onWall(x, T.liftDoors, "Lift. Guests only. Haan, sab guests hi bolte hain.");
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
}

function cinema(r: Room): void {
  const { width: w, height: h } = r;
  const mid = Math.floor(w / 2) - 1;
  // Left: the lobby with the snack counter. Right: the screen, behind a wall with a gap.
  r.counter(2, mid - 2, 4, T.snackCounter);
  staff(r, 3, 3, "venue.cashier");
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
function outletRoom(spec: OutletVenue): { room: Room; style: string } {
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
  crowd(r, rng.int(2, outlet.kind === "mall" || outlet.kind === "hotel" ? 6 : 4), people);
  return { room: r, style: outlet.kind };
}

// ---- Offices ----

const SIGNATURE: Record<string, OfficeStyle> = {
  toggle: "startup",
  macrosoft: "cubicles",
  infosus: "training",
  zomatoe: "startup",
  delight: "consulting",
};

const OFFICE_FLOORS: Record<OfficeStyle, number[]> = {
  open: [T.carpetBlue, OFFICE_CARPET, T.concrete],
  cubicles: [T.carpetBlue],
  pods: [OFFICE_CARPET, T.floorWood, T.carpetBlue],
  training: [OFFICE_CARPET],
  startup: [T.concrete, T.floorWood],
  consulting: [T.marble],
};

/** Signature floors: Zomatoe's red, Toggle's warm wood. */
const COMPANY_FLOORS: Record<string, number> = { zomatoe: T.carpetRed, toggle: T.floorWood };

/** The office layout for a tower: the Company's signature, or one picked by the tower's name. */
export function officeStyle(spec: OfficeVenue): OfficeStyle {
  const signature = spec.company ? SIGNATURE[spec.company] : undefined;
  if (signature) return signature;
  return seededRng(`office-style:${spec.label}`).pick(["open", "cubicles", "pods", "open", "pods"] as OfficeStyle[]);
}

const WHITEBOARD = [
  "Whiteboard: 'Q3 goals: 1. Synergy. 2. Bandwidth. 3. Circle back.' Someone drew a cat.",
  "Whiteboard: 'DO NOT ERASE' (written in 2021).",
  "Whiteboard: a flowchart that ends in 'profit?' with three question marks.",
  "Whiteboard: 'Lunch order: 4 paneer, 2 chicken, 1 Rahul who is \"not hungry\".'",
];

/** A glass meeting room in a corner: walls round three sides, a gap to walk in. */
function meetingRoom(r: Room, x: number, y: number, w: number, h: number, name: string): void {
  for (let xx = x; xx < x + w; xx++) {
    if (xx !== x + Math.floor(w / 2)) r.solid(xx, y + h - 1, T.glassWall);
    r.sign(xx, y + h - 1, `${name}. Booked 9 to 7 for a 'quick sync'.`);
  }
  for (let yy = y; yy < y + h - 1; yy++) {
    if (x > 1) r.solid(x, yy, T.glassWall);
    if (x + w - 1 < r.width - 2) r.solid(x + w - 1, yy, T.glassWall);
  }
  const ix = x + (x > 1 ? 1 : 0);
  const iw = w - (x > 1 ? 1 : 0) - (x + w - 1 < r.width - 2 ? 1 : 0);
  for (let xx = ix + 1; xx < ix + iw - 1; xx++) r.place(xx, y + 1, T.table);
  if (y === 2) r.onWall(ix + 1, T.whiteboard, r.rng.pick(WHITEBOARD));
  r.reserve(x + Math.floor(w / 2), y + h);
  r.reserve(x + Math.floor(w / 2), y + h - 2);
}

/** Rows of `tile` (desks, pods) with an aisle below each row and a gap every `run` tiles. */
function deskRows(r: Room, x0: number, x1: number, y0: number, y1: number, tile: number, run: number): void {
  for (let y = y0; y <= y1; y += 2)
    for (let x = x0; x <= x1; x++) if ((x - x0) % (run + 1) !== run) r.place(x, y, tile);
}

function pantry(r: Room, x: number, w: number, y: number): void {
  for (let xx = x; xx < x + w; xx++) r.place(xx, y, T.pantry);
  r.sign(x, y, "Pantry. Free chai. 'Free' biscuits locked in HR's drawer.");
}

function officeRoom(spec: OfficeVenue): { room: Room; style: string } {
  const style = officeStyle(spec);
  const rng = seededRng(`office:${spec.label}`);
  const w = rng.int(22, 26);
  const h = rng.int(15, 17);
  const floor = (spec.company ? COMPANY_FLOORS[spec.company] : undefined) ?? rng.pick(OFFICE_FLOORS[style]);
  const r = new Room(w, h, floor, rng);
  const cx = r.spawn.x;
  // Reception just inside the door, a guard by the exit.
  r.counter(cx + 2, cx + 4, h - 4, T.receptionDesk);
  staff(r, cx + 3, h - 5, "venue.concierge");
  for (let x = cx + 2; x <= cx + 4; x++)
    r.sign(x, h - 4, `${spec.label}. Reception. Sign the register. Yes, with the pen on a string.`);
  r.npc(cx - 1, h - 2, NPC_SPRITES.guard, "office.security-guard", false);
  r.reserve(cx - 1, h - 3);
  const left = 2;
  const right = w - 3;
  switch (style) {
    case "open":
      meetingRoom(r, right - 5, 2, 6, 4, "Meeting Room 'Everest'");
      deskRows(r, left, right - 7, 3, h - 6, T.deskPod, 4);
      pantry(r, right - 4, 4, h - 6);
      r.onWall(3, T.whiteboard, rng.pick(WHITEBOARD));
      break;
    case "cubicles":
      // Partition rows with desks tucked under them, aisles between.
      for (let y = 3; y <= h - 6; y += 3)
        for (let x = left; x <= right - 7; x++) {
          if ((x - left) % 6 === 5) continue;
          r.place(x, y, T.cubicle);
          r.place(x, y + 1, (x - left) % 2 ? T.deskPod : DESK_LAPTOP);
        }
      meetingRoom(r, right - 5, 2, 6, 4, "Conference Room B (A is a store room)");
      r.place(right, h - 6, T.serverRack);
      r.place(right - 1, h - 6, T.serverRack);
      pantry(r, right - 4, 2, h - 7);
      break;
    case "pods":
      for (let y = 3; y <= h - 7; y += 3)
        for (let x = left; x <= right - 1; x += 4) {
          if (x <= cx && cx <= x + 1) continue;
          for (const [dx, dy] of [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
          ] as const)
            r.place(x + dx, y + dy, T.deskPod);
        }
      meetingRoom(r, 1, h - 7, 5, 4, "Huddle Space 'Synergy'");
      r.onWall(right - 1, T.whiteboard, rng.pick(WHITEBOARD));
      break;
    case "training":
      // Rows of training desks facing the whiteboards.
      for (let x = 3; x < w - 3; x += 4) r.onWall(x, T.whiteboard, "Training day 47: 'What is Java?' Again.");
      deskRows(r, left, right, 4, h - 6, DESK_LAPTOP, 5);
      r.place(right, 3, T.plantPot);
      break;
    case "startup":
      // Bean bags, a ping-pong table, a big pantry and pods of desks.
      pantry(r, left, 6, 3);
      for (let x = right - 4; x <= right; x += 2) r.place(x, 3, T.beanBag);
      r.place(right - 2, 6, T.pingPong);
      r.place(right - 1, 6, T.pingPong);
      r.sign(right - 2, 6, "Ping-pong table. Used more than the Jira board.");
      r.sign(right - 1, 6, "Ping-pong table. Used more than the Jira board.");
      r.floor(left, 5, 6, 3, T.rug);
      r.place(left, 6, T.sofa);
      r.place(left + 1, 6, T.sofa);
      deskRows(r, left, right - 5, 8, h - 5, T.deskPod, 3);
      for (let y = 9; y <= h - 6; y += 3) r.place(right - 1, y, T.beanBag);
      r.onWall(w - 4, T.whiteboard, "Whiteboard: 'Move fast and break things.' Below: 'Things broken: prod.'");
      break;
    case "consulting":
      meetingRoom(r, 1, 2, 6, 4, "Client Room 'Strategy'");
      meetingRoom(r, w - 7, 2, 6, 4, "Client Room 'Transformation'");
      deskRows(r, left + 6, right - 6, 3, 5, T.deskPod, 3);
      // Archives: shelves of files and boxes nobody opens.
      for (let x = left; x <= left + 4; x++) r.place(x, h - 6, x % 2 ? T.shelf : T.boxes);
      deskRows(r, left + 6, right, 8, h - 6, T.deskPod, 3);
      break;
  }
  plants(r);
  crowd(r, rng.int(4, 6), ["office.intern", "office.manager", "office.hr", "office.intern"], STAFF_SPRITES);
  return { room: r, style };
}

/** A generated interior. Same spec, same room. */
export function generateVenue(spec: OutletVenue | OfficeVenue): Venue {
  const { room: r, style } = spec.kind === "outlet" ? outletRoom(spec) : officeRoom(spec);
  const title = spec.kind === "outlet" ? spec.outlet.name : spec.label;
  const pw = Math.min(6, Math.max(3, Math.ceil(title.length / 3)));
  const plaque: Plaque = { x: Math.floor((r.width - pw) / 2), y: 0, w: pw };
  for (let x = plaque.x; x < plaque.x + pw; x++) {
    r.deco[r.i(x, 0)] = T.plaque;
    r.sign(x, 1, r.signs.some((s) => s.tile.x === x && s.tile.y === 1) ? NO_SIGN : `${title}. ${welcome(spec)}`);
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
    style,
  };
}

function welcome(spec: OutletVenue | OfficeVenue): string {
  return spec.kind === "office"
    ? "Visitors please wait at reception. For 40 minutes."
    : "Welcome! Wi-Fi: ask the staff. Washroom: also ask.";
}
