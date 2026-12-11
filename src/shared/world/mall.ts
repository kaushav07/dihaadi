import type { Mall } from "../schema/world";
import { cinemaShopId, type MallShop, type MallShopCategory, mallPlan, mallShopId } from "./mall-shops";
import { Builder, type GridTile, randomFreeIn, reachableFrom } from "./neighbourhood";
import { type Rng, seededRng } from "./random";
import { NPC_SPRITES, T } from "./tiles";
import { exitGate, finish, ZONE_WIDTH, type ZoneLabel, type ZoneMap } from "./zone-map";

/**
 * A shopping mall, generated from its data: the frisking line at the door, floors of shop
 * fronts (real brand names, original art) joined by escalators, an atrium, a food court and the
 * multiplex upstairs. Open shops have someone at the door who sells; dying malls are half
 * shutters; dead ones are dust, cobwebs, one lonely guard and the one shop that never closed.
 * Size picks how many floors. Pure and seeded by the mall's id.
 */

/** Floors, walls and the atrium piece a mall is built from; picked per mall so they differ. */
type Palette = { floor: number; wall: number; centre: "fountain" | "inlay" | "selfie" };

const FLOORS = [T.mallFloorPearl, T.mallFloorGranite, T.mallFloorBeige, T.marble, T.floorChecker];
const WALLS = [T.mallWall, T.marbleWall, T.concreteWall, T.glassTeal, T.interiorWall];
const FLOOR_NAMES = ["Ground Floor", "First Floor", "Second Floor", "Third Floor", "Fourth Floor"];

const SHOPPERS = [
  NPC_SPRITES.aunty,
  NPC_SPRITES.uncle,
  NPC_SPRITES.student,
  NPC_SPRITES.officeWoman,
  NPC_SPRITES.officeGuy,
  NPC_SPRITES.tourist,
];
const CROWD_LINES = ["zone.mall-shopper", "zone.mall-shopper", "zone.mall-teen", "zone.mall-family"];
const STAFF = [NPC_SPRITES.officeWoman, NPC_SPRITES.officeGuy, NPC_SPRITES.student];

/** What the person at a shop's door says first, by what the shop sells. */
const GREETINGS: Partial<Record<MallShopCategory, string[]>> = {
  department: ["Welcome! Trial room ki line sirf 20 minute hai.", "Membership hai, sir? Points se ek moza free."],
  fashion: [
    "New collection, sir! Sale wala rack peeche hai, chupa ke rakha hai.",
    "Oversized fit hai. Sab kuch oversized hai, price bhi.",
  ],
  ethnic: [
    "Shaadi ka season hai, sir. Sherwani dekhni hai ya sirf kurta?",
    "Diwali collection aa gaya. Haan, June mein.",
  ],
  footwear: ["Size bataiye. Ek hi pair hai, par aapke size ka hai. Shayad.", "Leather hai, sir. Asli. Bilkul asli."],
  sports: [
    "Gym jaate ho? Nahi? Phir bhi shoes le lo, motivation milegi.",
    "Running shoes. Metro pakadne ke liye perfect.",
  ],
  electronics: [
    "Extended warranty le lo, sir. Phone gira toh hum bhi royenge.",
    "EMI pe le lo, no-cost. Cost baad mein pata chalega.",
  ],
  eyewear: ["Eye test free hai. Frame ka paisa lagega. Bahut lagega.", "Blue-cut lens, sir. Laptop walon ke liye."],
  watches: ["Smartwatch ya asli watch? Asli wali time batati hai bas.", "Gift wrap free hai, sir."],
  beauty: [
    "Tester laga ke dekho, madam. Teen tester ke baad sab same lagta hai.",
    "Membership pe 10% off. Bas 999 ki membership hai.",
  ],
  toys: [
    "Bachcha ro raha hai? Yahi toh business model hai.",
    "Soft toy le lo, sir. Bachche ke liye. Ya apne liye, hum judge nahi karte.",
  ],
  gifts: ["Birthday? Anniversary? 'Sorry' wala card bhi hai.", "Mug pe naam likhwa lo, 10 minute."],
  books: [
    "Bestsellers aage, asli kitaabein peeche.",
    "Bean bag pe baith ke padh lo, kharidna optional hai. Mat bolna kisi ko.",
  ],
  hypermarket: [
    "Trolley lo, aisle 4 mein Maggi, aisle 9 mein line.",
    "Teen ke saath ek free. Teen chahiye kisko, pata nahi.",
  ],
  luxury: [
    "Appointment hai, sir? Nahi? Koi baat nahi, dekhne ka bhi GST lagta hai.",
    "Ye bag 1.85 lakh ka hai. EMI 36 mahine. Aapki salary jitna.",
  ],
  gaming: [
    "Card recharge karo, sir. 500 mein 12 game. 11 mein haar jaoge.",
    "Bowling, VR, bumper cars. Bachpan wapas, wallet khaali.",
  ],
  coaching: [
    "IELTS? Canada? Demo class free hai, registration 99.",
    "Band 8 guaranteed. Guarantee ka matlab mat poochna.",
  ],
  bar: ["Happy hours 12 se 8. 'Happy' optional.", "Bucket offer hai, sir. Teen beer, ek regret."],
  food: ["Order bolo, pager lo. Pager bajega, khaana aayega.", "Combo mein Coke free. Coke ka paisa burger mein hai."],
  cafe: ["Naam bataiye, cup pe galat likhna hai.", "Oat milk, almond milk, soy milk. Bas doodh nahi hai."],
  multiplex: [
    "Recliner chahiye ya normal? Recliner mein neend free.",
    "Ticket lo, sir. Popcorn alag. Popcorn hi asli movie hai.",
  ],
  snacks: [
    "Popcorn large lo, sir. Medium ka price same hai, bas dil chhota hai.",
    "Nachos with cheese. Cheese extra. Haan, cheese bhi extra.",
  ],
};

/** What a shutter says. */
const SHUTTER = [
  "Shutter down. 'Coming Soon' board 2017 ka hai.",
  "TO LET. Builder se baat karo. Builder se koi baat nahi karta.",
  "Shutter pe likha hai: 'Renovation'. Dhool pe likha hai: 'Rahul + Priya'.",
  "Band hai. Andar se AC ki awaaz aati hai. Ya bhoot ki.",
];
const GONE_LINE = "Shutter down since 2022. 'Isse sasta aur achha kahin nahi.' Ab kahin nahi.";

/** Rows the lobby and security line take below the top wall. */
const LOBBY = 4;
const BAND = 2;
const CORRIDOR = 4;

export function generateMall(mall: Mall): ZoneMap {
  const plan = mallPlan(mall);
  const rng = seededRng(`mall:${mall.id}`);
  const dead = mall.status === "dead";
  const pal: Palette = {
    floor: dead ? T.mallFloorDusty : rng.pick(FLOORS),
    wall: rng.pick(WALLS),
    centre: rng.pick(["fountain", "inlay", "selfie"] as const),
  };

  // Height: lobby, each floor (upper floors add a railing and a landing), food court, cinema.
  const floorRows = plan.floors.map((bands, f) => (f > 0 ? 2 : 0) + bands.length * (BAND + CORRIDOR));
  const foodRows = 2 + BAND + 1 + (mall.size === "mega" ? 6 : 4);
  const cinemaRows = plan.cinema ? 2 + 3 + 3 : 0;
  const height = 1 + LOBBY + floorRows.reduce((a, b) => a + b, 0) + foodRows + cinemaRows + 1;
  const W = ZONE_WIDTH;
  const b = new Builder(W, height, rng);
  b.paint(1, 1, W - 2, height - 2, pal.floor);
  const cx = Math.floor(W / 2);
  const labels: ZoneLabel[] = [{ x: cx - 8, y: 0, w: 16, text: mall.name }];
  const spawn = exitGate(b, "Exit");
  let y = 1;

  y = lobby(b, mall, pal, y, cx);
  let upper = 0;
  for (const [f, bands] of plan.floors.entries()) {
    if (f > 0) {
      y = slab(b, rng, pal, y, labels, FLOOR_NAMES[f] ?? `Floor ${f}`);
      upper = f;
    }
    for (const [k, shops] of bands.entries()) {
      y = shopBand(b, mall, rng, pal, shops, y, labels);
      corridor(b, mall, rng, pal, y, f === 0 && k === 0);
      y += CORRIDOR;
    }
  }
  y = slab(b, rng, pal, y, labels, `${FLOOR_NAMES[upper + 1] ?? "Top Floor"}: Food Court`);
  y = foodCourt(b, mall, rng, plan.food, y, labels);
  if (plan.cinema) {
    y = slab(b, rng, pal, y, labels, `${FLOOR_NAMES[upper + 2] ?? "Top Floor"}: ${plan.cinema.name}`);
    cinema(b, mall, rng, plan.cinema, y, labels);
  }

  crowd(b, mall, rng, spawn);
  return finish(b, mall.name, labels, spawn);
}

/**
 * The way in: a directory board, then the security line across the hall with two frisking gates
 * (a bag scanner between them) and the guards just inside. A dead mall has one gate and a
 * guard who is glad of the company.
 */
function lobby(b: Builder, mall: Mall, pal: Palette, y: number, cx: number): number {
  const dead = mall.status === "dead";
  const line = y + 2;
  for (let x = 1; x < b.width - 1; x++) b.solid(x, line, pal.wall);
  const gates = dead ? [cx] : [cx - 2, cx + 2];
  for (const gx of gates) {
    b.build[b.i(gx, line)] = -1;
    b.collide[b.i(gx, line)] = false;
    b.overlay(gx, line, T.metalDetector, false);
    b.sign(
      gx,
      line,
      dead
        ? "Metal detector. Bulb fuse hai. Beep sirf yaadon mein hota hai."
        : "Frisking gate. Ladies ki line alag, parde ke peeche. Beep hua toh belt hai.",
    );
    b.reserve(gx, line - 1);
    b.reserve(gx, line + 1);
  }
  if (!dead) {
    b.overlay(cx, line, T.bagScanner, true);
    b.sign(cx, line, "Bag scanner. Tiffin bhi daalo. Haan, rajma bhi.");
  }
  // The directory either side of the spawn, a step down.
  for (const dx of [-4, 4]) {
    b.overlay(cx + dx, y + 1, T.signboard, true);
    b.sign(cx + dx, y + 1, `${mall.name}, ${mall.locality}. ${mall.quip}`);
  }
  for (const gx of dead ? [cx] : [cx - 2, cx + 2]) {
    const gxSide = gx + (gx < cx ? -1 : 1);
    b.npc(gxSide, line + 1, NPC_SPRITES.guard, dead ? "zone.mall-ghost-guard" : "zone.mall-guard", false, "up");
  }
  return line + 2;
}

/** A railing across the hall with an escalator gap, and an open landing under it. */
function slab(b: Builder, rng: Rng, pal: Palette, y: number, labels: ZoneLabel[], name: string): number {
  const gap = rng.int(4, b.width - 7);
  // Nothing may stand in front of the escalator on the floor below.
  for (const x of [gap, gap + 1]) {
    const k = b.i(x, y - 1);
    if (b.build[k] !== -1) continue;
    b.deco[k] = -1;
    b.collide[k] = false;
    b.reserve(x, y - 1);
  }
  for (let x = 1; x < b.width - 1; x++) {
    if (x === gap || x === gap + 1) {
      b.overlay(x, y, T.escalator, false);
      b.sign(x, y, `Escalator. ${name} ↓. Ek side khade raho, doosri side chalo. Koi nahi sunta.`);
      continue;
    }
    b.solid(x, y, T.railing);
  }
  b.sign(gap - 1, y, "Railing pe mat jhuko. Selfie bhi nahi.");
  b.reserve(gap, y + 1);
  b.reserve(gap + 1, y + 1);
  b.paint(1, y + 1, b.width - 2, 1, pal.floor);
  labels.push({ x: 2, y: y + 1, w: 16, text: name });
  return y + 2;
}

/**
 * A band of shop fronts facing down: the fascia with the name, the window and door below. Open
 * shops have someone at the door who sells; closed ones are shutters. Pillars between.
 */
function shopBand(
  b: Builder,
  mall: Mall,
  rng: Rng,
  pal: Palette,
  shops: MallShop[],
  y: number,
  labels: ZoneLabel[],
): number {
  const covered = new Set<number>();
  for (const shop of shops) {
    const door = shop.x + Math.floor(shop.w / 2);
    const gone = /big bazaar|food bazaar/i.test(shop.name);
    for (let x = shop.x; x < shop.x + shop.w; x++) {
      covered.add(x);
      b.solid(x, y, T.fascia);
      if (shop.open) b.solid(x, y + 1, x === door ? T.glassDoor : rng.chance(0.25) ? T.mannequin : T.storefront);
      else b.solid(x, y + 1, rng.chance(0.5) ? T.shutterToLet : T.shutter);
      const text = shop.open
        ? `${shop.name}. ${pick(rng, shop.category)}`
        : gone
          ? `${shop.name}. ${GONE_LINE}`
          : `${shop.name}. ${rng.pick(SHUTTER)}`;
      b.sign(x, y + 1, text);
      b.sign(x, y, text);
    }
    labels.push({ x: shop.x, y, w: shop.w, text: shop.open ? shop.name : `${shop.name} (closed)` });
    // An open shop's glass door leads inside, where the cashier sells (mall-rooms.ts).
    if (shop.open) {
      b.doors.push({ tile: { x: door, y: y + 1 }, target: "shop", label: shop.name, shop: shop.name });
      b.reserve(door, y + 2);
    }
  }
  // Pillars between neighbouring fronts; the passage at the end stays open.
  for (const shop of shops) {
    const x = shop.x + shop.w;
    if (covered.has(x + 1)) {
      b.solid(x, y, pal.wall);
      b.solid(x, y + 1, pal.wall);
    }
  }
  return y + BAND;
}

function pick(rng: Rng, category: MallShopCategory): string {
  return rng.pick(GREETINGS[category] ?? GREETINGS.fashion ?? ["Aaiye!"]);
}

/**
 * The hall in front of a band: the row by the doors kept for the staff, kiosks, plants and
 * benches in the middle two rows (never two blocks one above the other), and on the ground
 * floor the atrium piece: a fountain, an inlaid medallion, or a selfie point.
 */
function corridor(b: Builder, mall: Mall, rng: Rng, pal: Palette, y: number, atrium: boolean): void {
  const dead = mall.status === "dead";
  const mid = y + 1;
  if (atrium) {
    const ax = rng.pick([6, Math.floor(b.width / 2) - 2, b.width - 10]);
    if (pal.centre === "fountain") {
      for (let x = ax; x < ax + 4; x++) b.overlay(x, mid, dead ? T.cobweb : T.fountain, !dead);
      b.sign(
        ax,
        mid,
        dead ? "Fountain. Paani 2018 mein gaya, sikke abhi bhi hain." : "Fountain. Sikka daalo, sale milegi.",
      );
    } else if (pal.centre === "inlay") {
      for (let x = ax; x < ax + 4; x++) b.paint(x, mid, 1, 2, T.atriumInlay);
      b.overlay(ax - 1, mid, T.plantPot, true);
      b.overlay(ax + 4, mid, T.plantPot, true);
    } else {
      b.overlay(ax, mid, T.balloons, true);
      b.overlay(ax + 2, mid, T.statue, true);
      b.sign(ax + 2, mid, "Selfie point. Line mein lago. Haan, selfie ki bhi line hai.");
    }
  }
  const kiosks = dead ? 0 : rng.int(1, 3);
  for (let n = 0, tries = 0; n < kiosks + 3 && tries < 40; tries++) {
    const x = rng.int(2, b.width - 3);
    const row = mid + rng.int(0, 1);
    const other = row === mid ? row + 1 : row - 1;
    if (!b.isFree(x, row) || !b.isFree(x, other) || !b.isFree(x - 1, row) || !b.isFree(x + 1, row)) continue;
    if (n < kiosks) {
      b.overlay(x, row, T.kiosk, true);
      b.sign(x, row, "Kiosk. Phone cover, hand cream, naam chawal pe. Sab ek trolley mein.");
      if (b.isFree(x + 1, row)) b.npc(x + 1, row, NPC_SPRITES.hawker, "zone.mall-kiosk", false, "down");
    } else b.overlay(x, row, rng.chance(0.6) ? T.plantPot : T.bench, true);
    n++;
  }
  if (dead || mall.status === "dying")
    for (let x = 1; x < b.width - 1; x++)
      for (const row of [y, y + 3])
        if (b.isFree(x, row) && rng.chance(dead ? 0.12 : 0.04)) b.overlay(x, row, T.cobweb, false);
}

/** Counters along the top with someone at each, tables below with people eating. */
function foodCourt(b: Builder, mall: Mall, rng: Rng, food: MallShop[], y: number, labels: ZoneLabel[]): number {
  for (const shop of food) {
    for (let x = shop.x; x < shop.x + shop.w; x++) {
      b.solid(x, y, T.fascia);
      b.overlay(x, y + 1, shop.open ? T.foodStall : T.shutter, true);
      const text = shop.open ? `${shop.name}. ${pick(rng, shop.category)}` : `${shop.name}. ${rng.pick(SHUTTER)}`;
      b.sign(x, y + 1, text);
    }
    labels.push({ x: shop.x, y, w: shop.w, text: shop.open ? shop.name : `${shop.name} (closed)` });
    if (!shop.open) continue;
    const at = shop.x + 1;
    b.npc(at, y + 2, rng.pick(STAFF), "zone.mall-food", false, "down");
    const keeper = b.npcs[b.npcs.length - 1] as (typeof b.npcs)[number];
    keeper.name = shop.name;
    keeper.lines = [pick(rng, shop.category), ...rng.shuffle(GREETINGS.food ?? []).slice(0, 1)];
    keeper.shop = mallShopId(mall.id, shop.name);
  }
  // Tables in every other row and column of the seating, never touching each other.
  const top = y + BAND + 2;
  const rows = mall.size === "mega" ? 6 : 4;
  const table = mall.status === "open" ? T.cafeteriaTable : T.plasticTable;
  for (let row = top; row < y + BAND + 1 + rows; row += 2)
    for (let x = 3 + (row % 4 === 0 ? 0 : 2); x < b.width - 3; x += 4) {
      if (!b.isFree(x, row)) continue;
      b.overlay(x, row, table, true);
      b.sign(
        x,
        row,
        mall.status === "open"
          ? "Table. Tray yahin chhod ke jaana mana hai. Sab chhodte hain."
          : "Table. Dhool ki layer, aur ek purana bill.",
      );
    }
  return y + BAND + 1 + rows;
}

/** The multiplex: marquee and posters, the box office and the snack counter, a queue. */
function cinema(
  b: Builder,
  mall: Mall,
  rng: Rng,
  cin: NonNullable<ReturnType<typeof mallPlan>["cinema"]>,
  y: number,
  labels: ZoneLabel[],
): void {
  const x0 = 6;
  const x1 = b.width - 7;
  for (let x = x0; x <= x1; x++) {
    b.solid(x, y, T.marquee);
    b.solid(x, y + 1, T.cinemaWall);
    b.sign(
      x,
      y,
      `${cin.name}. ${cin.open ? "Aaj ke shows: 10:15, 1:40, 4:50, 9:30. Sab housefull, sirf aapke liye nahi." : "Cinema band hai. Last show 2019 mein chala tha."}`,
    );
  }
  labels.push({ x: x0, y, w: x1 - x0 + 1, text: cin.open ? cin.name : `${cin.name} (closed)` });
  const box = x0 + 3;
  const snacks = x1 - 3;
  b.solid(box, y + 1, cin.open ? T.boxOffice : T.shutter);
  b.solid(snacks, y + 1, cin.open ? T.snackCounter : T.shutter);
  for (const px of [x0 + 7, x0 + 9, x1 - 9, x1 - 7]) {
    b.solid(px, y + 1, T.moviePoster);
    b.sign(px, y + 1, rng.pick(POSTERS));
  }
  b.sign(box, y + 1, cin.open ? "Box office. Recliner, gold, ya 'front row neck pain'." : "Box office. Shutter down.");
  // The way into the halls, between the counters: the usher checks tickets.
  const hall = Math.floor((x0 + x1) / 2);
  b.solid(hall, y + 1, cin.open ? T.hallDoor : T.shutter);
  b.sign(
    hall,
    y + 1,
    cin.open ? "Audi entry. Ticket dikhao, bag dikhao, popcorn mat chhupao." : "Audi band. Andar sirf andhera.",
  );
  if (cin.open) {
    b.doors.push({ tile: { x: hall, y: y + 1 }, target: "hall", label: `${cin.name} Audis` });
    b.reserve(hall, y + 2);
  }
  b.sign(snacks, y + 1, cin.open ? "Popcorn counter. Price ki baat mat karo." : "Popcorn ki khushboo abhi bhi hai.");
  if (!cin.open) return;
  for (const [x, shop] of [
    [box, cin.boxOffice],
    [snacks, cin.snacks],
  ] as const) {
    b.npc(x, y + 2, NPC_SPRITES.officeGuy, "zone.mall-usher", false, "down");
    const keeper = b.npcs[b.npcs.length - 1] as (typeof b.npcs)[number];
    keeper.name = shop.name;
    keeper.lines = [pick(rng, shop.category)];
    // The box office sells seats at its own counter (shared/cinema.ts); the snack counter its menu.
    keeper.shop = shop.category === "multiplex" ? cinemaShopId(mall.id) : mallShopId(mall.id, shop.name);
  }
  // A queue for the next show, in the row below the counters' staff, with gaps.
  for (let x = box + 2; x < box + 7; x += 2)
    if (b.isFree(x, y + 3)) b.npc(x, y + 3, rng.pick(SHOPPERS), "zone.mall-teen", false, "up");
}

const POSTERS = [
  "Poster: 'Dilli Dhamaka 3'. Hero ke bal 1 crore ke hain.",
  "Poster: 'Ghost Mall'. Horror. Based on a true story. Is mall ki.",
  "Poster: 'Appraisal'. Tragedy, 3 ghante.",
  "Poster: 'Metro Love Story'. Rajiv Chowk pe milte hain, Dwarka pe bichhadte hain.",
  "Poster: 'Kal Ho Na Ho Salary'. Rated A for Anxiety.",
];

/** Shoppers walking around: busy when open, a handful when dying, a cleaner and pigeons when dead. */
function crowd(b: Builder, mall: Mall, rng: Rng, spawn: GridTile): void {
  const reach = reachableFrom(b, spawn);
  const floors = mallPlan(mall).floors.length;
  const count = mall.status === "open" ? 10 + floors * 6 : mall.status === "dying" ? 3 + floors : 0;
  for (let n = count; n > 0; n--) {
    const t = randomFreeIn(b, reach, spawn, 5, b.height - 2);
    if (!t) continue;
    if (rng.chance(0.12)) b.npc(t.x, t.y, NPC_SPRITES.kid, "zone.kid", true);
    else b.npc(t.x, t.y, rng.pick(SHOPPERS), rng.pick(CROWD_LINES), true);
  }
  const cleaner = randomFreeIn(b, reach, spawn, 5, b.height - 2);
  if (cleaner) b.npc(cleaner.x, cleaner.y, NPC_SPRITES.uncle, "zone.mall-cleaner", true);
  if (mall.status === "dead")
    for (let n = rng.int(2, 4); n > 0; n--) {
      const t = randomFreeIn(b, reach, spawn, 5, b.height - 2);
      if (t) b.npc(t.x, t.y, NPC_SPRITES.pigeon, "zone.pigeon", true);
    }
}
