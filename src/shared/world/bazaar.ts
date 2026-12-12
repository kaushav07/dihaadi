import type { Market, MarketStall } from "../schema/world";
import { type BazaarStyle, bazaarStyle, type Goods, matchesType, styledGoods } from "./bazaar-style";
import { LOCAL_SPRITES, localLineSet } from "./locals";
import { Builder, EMPTY, type GridTile, HOUSE_ROOFS, HOUSE_WALLS, randomFreeIn, reachableFrom } from "./neighbourhood";
import { type Rng, seededRng } from "./random";
import { NPC_SPRITES, T } from "./tiles";
import { exitGate, finish, ZONE_WIDTH, type ZoneLabel, type ZoneMap } from "./zone-map";

/**
 * A street market (Sarojini Nagar, Janpath, Chandni Chowk...) generated from its data: dense
 * rows of stalls and carts with narrow lanes between, hawkers by their stalls shouting the
 * market's lines, its famous shops along the bottom, and a crowd. Pure and seeded by the
 * market's id.
 */

/** Stall types by the words they start with; the first match wins. */
const GOODS: [string[], Goods][] = [
  [["momos", "laphing"], { tile: T.momoSteamer, cart: true, vendor: "Momo Wala" }],
  [["juice", "lassi"], { tile: T.juiceCart, cart: true, vendor: "Juice Wala" }],
  [["kulfi"], { tile: T.iceCreamCart, cart: true, vendor: "Kulfi Wala" }],
  [["chai", "tea", "cafes"], { tile: T.chaiCart, cart: true, vendor: "Chai Wala" }],
  [
    [
      "chaat",
      "golgappe",
      "chinese-chaat",
      "snacks",
      "sandwich",
      "food",
      "kebab",
      "nihari",
      "chole",
      "parathas",
      "thali",
      "restaurants",
    ],
    { tile: T.chaatCart, cart: true, vendor: "Chaat Wala" },
  ],
  [["footwear", "shoes", "leather"], { tile: T.shoePile, cart: false, vendor: "Joote Wala" }],
  [
    ["jewellery", "bangles", "beads", "gold", "silver-jewellery", "cosmetics", "beauty", "attar", "perfume"],
    { tile: T.jewelleryTray, cart: false, vendor: "Jhumke Wali" },
  ],
  [
    [
      "books",
      "comics",
      "magazines",
      "textbooks",
      "exam-guides",
      "maps",
      "stationery",
      "paper",
      "wedding-cards",
      "copying",
      "cds",
    ],
    { tile: T.bookPile, cart: false, vendor: "Kitaab Wala" },
  ],
  [
    ["spices", "herbs", "dry-fruits", "pickles", "vegetables", "fruits", "fish", "meat", "incense"],
    { tile: T.spiceSacks, cart: false, vendor: "Masale Wala" },
  ],
  [["phone-covers", "mobile-accessories", "earphones"], { tile: T.phoneCoverBoard, cart: false, vendor: "Cover Wala" }],
  [
    [
      "electronics",
      "cables",
      "lights",
      "lanterns",
      "cameras",
      "laptops",
      "keyboards",
      "printer",
      "software",
      "spares",
      "chemists",
    ],
    { tile: T.gadgetTable, cart: false, vendor: "Gadget Wala" },
  ],
  [["utensils", "brass", "copper", "plastic"], { tile: T.utensilStack, cart: false, vendor: "Bartan Wala" }],
  [["garlands", "flowers"], { tile: T.garlandStall, cart: false, vendor: "Phool Wala" }],
  [["sweets", "jalebi", "bakery"], { tile: T.sweetsCounter, cart: false, vendor: "Halwai" }],
  [
    [
      "clothes",
      "jeans",
      "tshirts",
      "kurtas",
      "shirts",
      "readymade",
      "sarees",
      "lehenga",
      "lehengas",
      "suits",
      "suit-pieces",
      "dupattas",
      "burqa",
      "textiles",
      "fabric",
      "boutiques",
      "turbans",
      "saree-falls",
      "lace",
      "zari-trim",
      "tassels",
      "bags",
      "jholas",
      "wedding-bags",
    ],
    { tile: T.clothesRack, cart: false, vendor: "Kapde Wala" },
  ],
];

const CRAFTS: Goods = { tile: T.handicraftStall, cart: false, vendor: "Dastkaar" };

/** Stall types that are not stalls: rickshaws and porters crowd the entrance instead. */
const NOT_STALLS = new Set(["rickshaw", "porters"]);

/** What a stall of `type` sells and looks like: the market's own style first, then the plain bazaar's. */
export function goodsFor(type: string, style: BazaarStyle | null = null): Goods {
  const own = styledGoods(style, type);
  if (own) return own;
  for (const [words, goods] of GOODS) if (matchesType(words, type)) return goods;
  return CRAFTS;
}

const AWNINGS = [T.stallRed, T.stallBlue, T.stallYellow, T.stallGreen, T.stallPink];
const PITCH = [
  "Le lo, le lo!",
  "Aaj ka rate, kal nahi milega!",
  "Dekhne ka paisa nahi lagta!",
  "Ek baar haath laga ke dekho!",
  "Bohni ka time hai, sasta de dunga!",
];
const SIGN_QUIPS = [
  "Fixed price.* (*Fixed nahi hai.)",
  "Rate puchne ka charge nahi.",
  "Ek baar bika maal wapas nahi hoga. Kabhi nahi.",
  "Trial nahi. Bharosa karo.",
  "Udhaar kal. Kal kabhi nahi aata.",
];
const SHOP_QUIPS = [
  "Since 1962. Same counter, same uncle.",
  "Fixed price shop. Haan, sach mein.",
  "Wholesale bhi, retail bhi, emotional support bhi.",
  "AC shop. AC kharaab hai.",
];
const FALLBACK_SHOPS = ["Gupta Emporium", "New Fashion Point", "Jai Ambe Traders", "Delhi Darbar"];
const SHOPPERS = [
  NPC_SPRITES.aunty,
  NPC_SPRITES.student,
  NPC_SPRITES.officeWoman,
  NPC_SPRITES.officeGuy,
  NPC_SPRITES.uncle,
];

/** At most this many stalls in one market, so the map stays a few screens tall. */
const MAX_STALLS = 44;

/** Rows: wall, two entrance rows, then per stall pair a 2-row lane, a stall row facing up and one facing down. */
const ENTRANCE_ROWS = 3;
const PAIR_ROWS = 4;
/** The last lane (2), the shop band (4), the shop fronts and the footpath (2), and the wall. */
const TAIL_ROWS = 9;

export type MarketOptions = {
  /**
   * Leave the top wall open (no exit gate) so the market can sit under a street, joined to
   * its bottom footpath.
   */
  openTop?: boolean;
};

/** How many stall pairs a market gets for its stall count. */
function pairsFor(count: number): number {
  return Math.min(4, Math.max(2, Math.ceil(count / 24)));
}

export function marketHeight(market: Market): number {
  return ENTRANCE_ROWS + pairsFor(stallQueueLength(market)) * PAIR_ROWS + TAIL_ROWS;
}

function stallQueueLength(market: Market): number {
  const n = market.stalls.filter((s) => !NOT_STALLS.has(s.type)).reduce((sum, s) => sum + Math.min(s.count, 8), 0);
  return Math.min(n, MAX_STALLS);
}

function stallQueue(market: Market, rng: Rng, style: BazaarStyle | null): MarketStall[] {
  const items: MarketStall[] = [];
  for (const s of market.stalls) {
    if (NOT_STALLS.has(s.type)) continue;
    for (let n = 0; n < Math.min(s.count, 8); n++) items.push(s);
  }
  const shuffled = rng.shuffle(items);
  const queue = shuffled.slice(0, MAX_STALLS);
  // A market's signature stalls always make the cut: each takes the place of a plain one.
  const signature = new Set(style?.signature ?? []);
  for (const type of signature) {
    if (queue.some((s) => s.type === type)) continue;
    const stall = shuffled.find((s) => s.type === type);
    const at = queue.findLastIndex((s) => !signature.has(s.type));
    if (stall && at >= 0) queue[at] = stall;
  }
  return queue;
}

/** A hawker's lines: the stall's own price line first, then a few of the market's shouts. */
function hawkerLines(market: Market, stall: MarketStall, rng: Rng): string[] {
  return [`${stall.label}! ${rng.pick(PITCH)}`, ...rng.shuffle(market.hawkerLines).slice(0, 3)];
}

export function generateMarket(market: Market, opts: MarketOptions = {}): ZoneMap {
  const rng = seededRng(`market:${market.id}`);
  const style = bazaarStyle(market.id);
  const queue = stallQueue(market, rng, style);
  const pairs = pairsFor(queue.length);
  const height = ENTRANCE_ROWS + pairs * PAIR_ROWS + TAIL_ROWS;
  const W = ZONE_WIDTH;
  const b = new Builder(W, height, rng);
  b.paint(1, 1, W - 2, height - 2, style?.floor ?? T.marketFloor);
  const cx = Math.floor(W / 2);
  const labels: ZoneLabel[] = [{ x: cx - 7, y: 0, w: 14, text: market.name }];

  let spawn: GridTile;
  if (opts.openTop) {
    for (let x = 1; x < W - 1; x++) {
      const k = b.i(x, 0);
      b.build[k] = EMPTY;
      b.collide[k] = false;
      b.ground[k] = T.marketFloor;
    }
    b.reserve(cx, 1);
    spawn = { x: cx, y: 1 };
  } else spawn = exitGate(b, "Exit");

  // The entrance: signboards either side of the way in, police barricades, parked rickshaws.
  const intro = `${market.name}. ${market.vibe}`;
  for (const x of [cx - 2, cx + 2]) {
    b.overlay(x, 1, T.signboard, true);
    b.sign(x, 1, intro);
  }
  for (const x of [cx - 6, cx - 5, cx + 5, cx + 6]) {
    b.overlay(x, 2, T.crowdBarrier, true);
    b.sign(x, 2, style?.welcome ?? "Swagat hai! Bhaav zaroor karein, muskura ke.");
  }
  const rickshaws = market.stalls.some((s) => NOT_STALLS.has(s.type)) ? [2, 3, 4, W - 5, W - 4, W - 3] : [2, W - 3];
  for (const x of rickshaws) {
    b.overlay(x, 1, T.cycleRickshaw, true);
    b.sign(x, 1, "Cycle rickshaw. 'Kahan chaloge?' 'Jahan aap bolo, rate main bolunga.'");
  }

  // Stall rows, with cross-lanes cut through each pair so every lane joins the next.
  const vendorsAt = new Set<number>();
  const laneOf = (y: number) => (y - ENTRANCE_ROWS) % PAIR_ROWS;
  const vendor = (x: number, y: number, stall: MarketStall, goods: Goods): void => {
    // Two people on both rows of a 2-row lane, side by side or corner to corner, would close it.
    const other = laneOf(y) === 0 ? y + 1 : y - 1;
    for (let dx = -1; dx <= 1; dx++) if (vendorsAt.has(b.i(x + dx, other))) return;
    if (!b.isFree(x, y)) return;
    vendorsAt.add(b.i(x, y));
    b.npc(x, y, NPC_SPRITES.hawker, "zone.shopper", false);
    const npc = b.npcs[b.npcs.length - 1] as (typeof b.npcs)[number];
    npc.name = goods.vendor;
    npc.lines = hawkerLines(market, stall, rng);
  };
  const clutter = style?.clutter ?? [];
  const filler = (): number =>
    clutter.length > 0 && rng.chance(0.4) ? rng.pick(clutter) : rng.chance(0.5) ? T.tarpRoof : T.boxes;
  let next = 0;
  for (let p = 0; p < pairs; p++) {
    const laneTop = ENTRANCE_ROWS + p * PAIR_ROWS;
    const gaps = new Set<number>();
    for (let g = rng.int(4, 8); g + 1 <= W - 3; g += rng.int(8, 11)) {
      gaps.add(g);
      gaps.add(g + 1);
    }
    for (const [row, laneRow] of [
      [laneTop + 2, laneTop + 1],
      [laneTop + 3, laneTop + 4],
    ] as const) {
      let x = 1;
      while (x <= W - 2) {
        if (gaps.has(x)) {
          x++;
          continue;
        }
        let end = x;
        while (end + 1 <= W - 2 && !gaps.has(end + 1)) end++;
        const stall = queue[next];
        if (!stall) {
          // Out of stalls: crates and tarps (and the market's own clutter), with the odd opening.
          if (rng.chance(0.6)) b.overlay(x, row, filler(), true);
          x++;
          continue;
        }
        const goods = goodsFor(stall.type, style);
        const w = goods.cart ? 1 : rng.int(2, 3);
        if (x + w - 1 > end) {
          for (let xx = x; xx <= end; xx++) b.overlay(xx, row, filler(), true);
          x = end + 1;
          continue;
        }
        next++;
        const text = `${stall.label}. ${rng.pick(SIGN_QUIPS)}`;
        if (goods.cart) b.overlay(x, row, goods.tile, true);
        else {
          b.overlay(x, row, rng.chance(0.25) ? T.tarpRoof : rng.pick(style?.awnings ?? AWNINGS), true);
          for (let xx = x + 1; xx < x + w; xx++) b.overlay(xx, row, goods.tile, true);
        }
        for (let xx = x; xx < x + w; xx++) b.sign(xx, row, text);
        if (goods.cart || rng.chance(0.85)) vendor(x, laneRow, stall, goods);
        x += w;
      }
    }
  }

  // The famous shops along the bottom, facing the footpath, a shopkeeper outside each.
  const bandBottom = height - 5;
  const spots = market.famousSpots.length >= 2 ? market.famousSpots : [...market.famousSpots, ...FALLBACK_SHOPS];
  let x = 1 + rng.int(0, 2);
  for (const spot of spots) {
    const w = Math.min(7, Math.max(5, Math.ceil(spot.length / 3)));
    if (x + w - 1 > W - 2) break;
    const building = b.building(x, bandBottom, w, 4, {
      roof: rng.pick(HOUSE_ROOFS),
      wall: rng.pick(HOUSE_WALLS),
      wallRows: 2,
    });
    const awning = rng.pick([T.awningRed, T.awningGreen, T.awningBlue, T.awningYellow]);
    const quip = rng.pick(SHOP_QUIPS);
    for (let xx = x; xx < x + w; xx++) {
      b.overlay(xx, bandBottom, awning, true);
      b.overlay(xx, bandBottom - 1, T.shopWindow, true);
      b.sign(xx, bandBottom, `${spot}. ${quip}`);
    }
    if (building.roofRows > 0 && rng.chance(0.6)) b.tank(building);
    labels.push({ x, y: bandBottom - 1, w, text: spot });
    b.npc(x + 1, bandBottom + 1, NPC_SPRITES.uncle, "venue.shopkeeper", false);
    const keeper = b.npcs[b.npcs.length - 1] as (typeof b.npcs)[number];
    keeper.name = spot;
    keeper.lines = [
      `Aaiye, ${spot} mein swagat hai! Andar aao, dekhne ka paisa nahi.`,
      `${spot}: ${quip}`,
      ...rng.shuffle(market.hawkerLines).slice(0, 2),
    ];
    x += w + 2;
  }

  // The crowd: busier than any street. Tourists where tourists go; the odd dog or cow.
  const reach = reachableFrom(b, spawn);
  const touristy = /janpath|tibetan|paharganj|majnu|dilli-haat|khan|hauz-khas|chandni|palika/.test(market.id);
  for (let n = 10 + pairs * 4; n > 0; n--) {
    const t = randomFreeIn(b, reach, spawn, 1, height - 2);
    if (!t) continue;
    const locals = style?.locals ?? [];
    if (locals.length > 0 && rng.chance(0.2)) {
      const kind = rng.pick(locals);
      b.npc(t.x, t.y, LOCAL_SPRITES[kind], localLineSet(kind), true);
    } else if (touristy && rng.chance(0.25)) b.npc(t.x, t.y, NPC_SPRITES.tourist, "zone.tourist", true);
    else if (rng.chance(0.15)) b.npc(t.x, t.y, NPC_SPRITES.kid, "zone.kid", true);
    else b.npc(t.x, t.y, rng.pick(SHOPPERS), "zone.shopper", true);
  }
  for (const [sprite, id] of [
    [NPC_SPRITES.dog, "zone.dog"],
    [NPC_SPRITES.cow, "zone.cow"],
  ] as const) {
    if (!rng.chance(0.6)) continue;
    const t = randomFreeIn(b, reach, spawn, ENTRANCE_ROWS, height - 2);
    if (t) b.npc(t.x, t.y, sprite, id, true);
  }
  return finish(b, market.name, labels, spawn);
}
