import { AISLE_AFTER, SEAT_ROWS, SEATS_PER_ROW, seatClass } from "../cinema";
import type { Mall } from "../schema/world";
import { type MallShop, type MallShopCategory, mallShopId } from "./mall-shops";
import type { GridTile } from "./neighbourhood";
import { seededRng } from "./random";
import { NPC_SPRITES, T } from "./tiles";
import { Room, roomVenue, type Venue } from "./venue";

/**
 * The inside of a mall's shops and its cinema hall, walked full screen like any Outlet. A shop
 * is furnished by what it sells (racks and trial rooms, a shoe wall, a wall of TVs, a beauty
 * counter, bookshelves...), with the cashier at the till selling its menu. A dying mall's shop
 * is half empty and on closing-down sale. Pure and seeded by the mall and the shop.
 */

type Layout = "clothes" | "shoes" | "gadgets" | "beauty" | "books" | "toys" | "store" | "department";

const LAYOUT: Record<MallShopCategory, Layout> = {
  department: "department",
  fashion: "clothes",
  ethnic: "clothes",
  luxury: "clothes",
  sports: "clothes",
  footwear: "shoes",
  electronics: "gadgets",
  eyewear: "beauty",
  watches: "gadgets",
  beauty: "beauty",
  books: "books",
  gifts: "toys",
  toys: "toys",
  hypermarket: "store",
  gaming: "toys",
  coaching: "books",
  bar: "store",
  food: "store",
  cafe: "store",
  multiplex: "store",
  snacks: "store",
};

const STAFF = [NPC_SPRITES.officeWoman, NPC_SPRITES.officeGuy, NPC_SPRITES.student];
const SHOPPERS = [
  NPC_SPRITES.aunty,
  NPC_SPRITES.uncle,
  NPC_SPRITES.student,
  NPC_SPRITES.officeWoman,
  NPC_SPRITES.tourist,
];

const TRIAL = [
  "Trial room. 'Max 3 items.' Aunty ke haath mein 11.",
  "Trial room. Andar se awaaz: 'Bhaiya, M size hai?'",
  "Trial room. Bahar line, andar selfie.",
];
const SALE = [
  "SALE! Upto 70% off*. *Sirf ek moze pe.",
  "End of Season Sale. Season khatam, sale nahi.",
  "Buy 2 Get 1. Teeno aapko nahi chahiye.",
];
const CLOSING = [
  "CLOSING DOWN. Everything must go. Rack bhi bik raha hai.",
  "Stock clearance. Stock kab ka clear ho gaya.",
];

/** A mall shop's room: `shop` must be one of the mall's open shops. */
export function generateMallShop(mall: Mall, shop: MallShop): Venue {
  const rng = seededRng(`mall-room:${mall.id}:${shop.name}`);
  const layout = LAYOUT[shop.category];
  const dying = mall.status !== "open";
  const big = layout === "department" || shop.anchor;
  const width = big ? 22 : rng.int(15, 18);
  const height = big ? 15 : rng.int(11, 13);
  const floor =
    layout === "gadgets" || layout === "beauty" ? T.shopFloorWhite : rng.pick([T.shopFloorWood, T.shopFloorWhite]);
  const r = new Room(width, height, floor, rng);
  const cx = Math.floor(width / 2);

  // The till, top right, with the cashier behind it: talk to them to buy.
  const tillX = width - 4;
  r.counter(tillX, tillX + 1, 4, T.till);
  r.sign(tillX, 4, `${shop.name}. Cash, card, UPI. 'Sir, mobile number?'`);
  r.npc(tillX, 3, rng.pick(STAFF), "zone.mall-salesman", false, { facing: "down" });
  const cashier = r.npcs[r.npcs.length - 1];
  if (cashier) {
    cashier.name = shop.name;
    cashier.lines = [`${shop.name} mein swagat hai! Bill yahin banega.`];
    cashier.shop = mallShopId(mall.id, shop.name);
  }
  if (r.isFree(tillX - 1, 4)) r.put(tillX - 1, 4, T.shoppingBags);

  // Things on the top wall, by what the shop sells.
  const wallTile: Record<Layout, number> = {
    clothes: T.shopRack,
    shoes: T.shoeWall,
    gadgets: T.tvWall,
    beauty: T.perfumeShelf,
    books: T.mallBookshelf,
    toys: T.toyShelf,
    store: T.shelf,
    department: T.shopRack,
  };
  for (let x = 1; x < tillX - 2; x++) {
    if (x === cx) continue;
    const tile = dying && rng.chance(0.4) ? T.emptyRack : wallTile[layout];
    r.onWall(x, tile, wallLine(layout, shop.name, tile === T.emptyRack));
  }

  // The floor: rows of displays with aisles between, by layout.
  const floorTile = (): number => {
    if (dying && rng.chance(0.35)) return rng.chance(0.5) ? T.emptyRack : T.dustSheet;
    switch (layout) {
      case "clothes":
        return rng.chance(0.2) ? T.mannequin : T.shopRack;
      case "shoes":
        return T.bench;
      case "gadgets":
        return T.gadgetDisplay;
      case "beauty":
        return T.beautyCounter;
      case "books":
        return T.mallBookshelf;
      case "toys":
        return T.toyShelf;
      case "store":
        return T.shelf;
      case "department":
        return rng.pick([T.shopRack, T.shopRack, T.beautyCounter, T.shoeWall, T.mannequin]);
    }
  };
  for (let y = 6; y < height - 3; y += 2)
    for (let x = 2; x < width - 2; x += 3) {
      if (x === cx || x + 1 === cx) continue;
      if (r.isFree(x, y)) r.put(x, y, floorTile());
      if (r.isFree(x + 1, y) && rng.chance(0.7)) r.put(x + 1, y, floorTile());
    }

  // Clothes shops have trial rooms down the left wall and a mirror; everyone loves a sale sign.
  if (layout === "clothes" || layout === "department") {
    for (const y of [3, 4])
      if (r.isFree(1, y)) {
        r.put(1, y, T.trialRoom);
        r.sign(1, y, rng.pick(TRIAL));
      }
    if (r.isFree(2, 3)) r.put(2, 3, T.mirror);
  }
  if (layout === "shoes" || layout === "beauty") if (r.isFree(1, 3)) r.put(1, 3, T.mirror);
  const saleX = 1;
  const saleY = height - 3;
  if (r.isFree(saleX, saleY)) {
    r.put(saleX, saleY, T.saleSign);
    r.sign(saleX, saleY, dying ? rng.pick(CLOSING) : rng.pick(SALE));
  }

  // A salesperson who follows you round, and some shoppers (a dying mall's shop has one, maybe).
  r.npc(cx - 2, 5, rng.pick(STAFF), "zone.mall-salesman", true);
  const shoppers = dying ? rng.int(0, 1) : rng.int(1, 3);
  for (let k = 0; k < shoppers; k++) {
    const x = rng.int(2, width - 3);
    const y = rng.int(5, height - 3);
    if (r.isFree(x, y)) r.npc(x, y, rng.pick(SHOPPERS), "zone.mall-shopper", true);
  }
  return roomVenue(r, shop.name, `mall-${layout}`, []);
}

function wallLine(layout: Layout, name: string, empty: boolean): string {
  if (empty) return "Khaali rack. Hangers hi hangers. Maal 2021 mein gaya.";
  switch (layout) {
    case "clothes":
    case "department":
      return `${name}. Naya collection. Har size hai, aapka nahi.`;
    case "shoes":
      return "Joote. Ek pair try karo, das dikhayenge.";
    case "gadgets":
      return "Sab TV pe ek hi ad chal raha hai. Bahut tez.";
    case "beauty":
      return "Testers. Haath pe 14 shades, ab sab ek jaisa lagta hai.";
    case "books":
      return "Books. Bestsellers aage, asli kitaabein peeche.";
    case "toys":
      return "Khilaune. Bachcha ro raha hai, papa bill dekh ke ro rahe hain.";
    case "store":
      return `${name}. Sab kuch milega, dhoondhna padega.`;
  }
}

/** The cinema hall: the screen at the top, rows A (front) to H (recliners) facing it, an exit door. */
export type CinemaHall = Venue & {
  /** Each seat's tile, by seat id ("E7"). */
  seats: Record<string, GridTile>;
};

/** One tile per seat, an aisle after seat {@link AISLE_AFTER}, a walkway down each side. */
const HALL_WIDTH = SEATS_PER_ROW + 1 + 4;

/**
 * A multiplex hall for a show: `taken` seats have someone in them, `mine` (the Player's) is
 * empty and walkable; every other seat blocks. The aisle and the side walkways lead to it.
 */
export function generateCinemaHall(
  mall: Mall,
  audi: number,
  taken: ReadonlySet<string>,
  mine: string | null,
): CinemaHall {
  const rng = seededRng(`hall:${mall.id}:${audi}`);
  const width = HALL_WIDTH;
  const height = 4 + SEAT_ROWS.length * 2 + 2;
  const r = new Room(width, height, T.hallFloor, rng);
  for (let x = 0; x < width; x++) {
    r.solid(x, 0, T.hallWall);
    r.solid(x, 1, x > 1 && x < width - 2 ? T.screen : T.hallWall);
  }
  for (let y = 0; y < height; y++) {
    r.solid(0, y, T.hallWall);
    r.solid(width - 1, y, T.hallWall);
  }
  for (let x = 0; x < width; x++) if (x !== r.exit.x) r.solid(x, height - 1, T.hallWall);
  r.put(r.exit.x, r.exit.y, T.hallDoor);
  r.sign(2, 1, `${mall.multiplex ?? "Cinema"} Audi ${audi}. Phone silent karo. Koi nahi karega.`);
  // The projector's light, falling down the middle aisle.
  const aisle = 2 + AISLE_AFTER;
  for (let y = 2; y < height - 2; y++) {
    r.floor(aisle, y, 1, 1, T.aisleRunner);
    r.floor(1, y, 1, 1, T.aisleStep);
    r.floor(width - 2, y, 1, 1, T.aisleStep);
  }
  const seats: Record<string, GridTile> = {};
  for (const [k, row] of SEAT_ROWS.entries()) {
    const y = 4 + k * 2;
    for (let n = 1; n <= SEATS_PER_ROW; n++) {
      const x = 1 + n + (n > AISLE_AFTER ? 1 : 0);
      const seat = `${row}${n}`;
      seats[seat] = { x, y };
      if (seat === mine) {
        r.floor(x, y, 1, 1, seatClass(seat) === "recliner" ? T.recliner : T.cinemaSeat);
        r.sign(x, y, `Seat ${seat}. Aapki seat. Bagal wala armrest le chuka hai.`);
        continue;
      }
      const tile = taken.has(seat) ? T.cinemaSeatTaken : seatClass(seat) === "recliner" ? T.recliner : T.cinemaSeat;
      r.put(x, y, tile);
    }
    // The row behind is the walkway to the seats.
    for (let x = 1; x < width - 1; x++) if (y + 1 < height - 2 && x !== aisle) r.floor(x, y + 1, 1, 1, T.hallFloor);
  }
  r.solid(r.exit.x - 1, height - 1, T.exitSign);
  r.sign(r.exit.x - 1, height - 1, "EXIT. Credits khatam hone se pehle sab yahin.");
  return { ...roomVenue(r, `${mall.multiplex ?? "Cinema"} Audi ${audi}`, "cinema-hall", []), seats };
}
