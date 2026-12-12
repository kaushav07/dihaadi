import type { LocalKind } from "./locals";
import { T } from "./tiles";

/**
 * Each real bazaar's own look: the ground underfoot, the awnings, the stalls only it has (and
 * the hawkers who sell from them, whose menus are in data/shop/catalog.json `vendors`), the
 * clutter in its gaps and the locals in its crowd. Sarojini is tarps and export-surplus heaps,
 * Karol Bagh is wedding wear and Gaffar's phone accessories, Chandni Chowk is spice mounds,
 * silver and jalebi kadhais. Markets without a style keep the plain bazaar look. Pure data.
 */

/** What a kind of stall shows on its table, whether it is a cart, and what its hawker is called. */
export type Goods = { tile: number; cart: boolean; vendor: string };

export type BazaarStyleId =
  | "sarojini"
  | "karol-bagh"
  | "lajpat"
  | "chandni-chowk"
  | "janpath"
  | "nehru-place"
  | "atta"
  | "galleria";

export type BazaarStyle = {
  id: BazaarStyleId;
  /** The ground of the lanes, or null for the plain market floor. */
  floor: number | null;
  /** Awnings over the stalls, picked one per stall. */
  awnings: readonly number[];
  /** This market's own stalls by stall type words (matched like the plain bazaar's), checked first. */
  goods: readonly (readonly [readonly string[], Goods])[];
  /** Stall types the market must show at least once, however the stalls shuffle. */
  signature: readonly string[];
  /** What fills gaps between stalls besides tarps and crates. */
  clutter: readonly number[];
  /** Locals in the crowd (shared/world/locals.ts). */
  locals: readonly LocalKind[];
  /** The sign on the barricades at the way in. */
  welcome: string;
};

const exportWala = (tile: number): Goods => ({ tile, cart: false, vendor: "Export Surplus Wala" });
const jhumkas: Goods = { tile: T.jhumkaBoard, cart: false, vendor: "Jhumka Wali" };
const lehenga: Goods = { tile: T.lehengaMannequin, cart: false, vendor: "Lehenga Wale" };
const gaffar: Goods = { tile: T.accessoryWall, cart: false, vendor: "Gaffar Accessories" };
const jholas: Goods = { tile: T.bagStack, cart: false, vendor: "Jhola Wala" };

export const BAZAAR_STYLES: Readonly<Record<BazaarStyleId, BazaarStyle>> = {
  sarojini: {
    id: "sarojini",
    floor: T.marketFloorBrick,
    awnings: [T.awningTarpBlue, T.awningTarpBlue, T.stallBlue, T.stallYellow, T.stallPink],
    goods: [
      [["clothes-export-surplus", "clothes-winter"], exportWala(T.exportHeap)],
      [["tees-100", "jeans"], exportWala(T.teeBoard)],
      [["jewellery-oxidised"], jhumkas],
    ],
    signature: ["clothes-export-surplus", "tees-100", "jeans"],
    clutter: [T.priceBoard, T.exportHeap],
    locals: [],
    welcome: "Sarojini: pehle ghoomo, phir bhaav karo, phir aur ghoomo.",
  },
  "karol-bagh": {
    id: "karol-bagh",
    floor: null,
    awnings: [T.awningWedding, T.awningWedding, T.stallRed, T.stallYellow],
    goods: [
      [["wedding-wear", "sarees", "lehenga"], lehenga],
      [["sherwani"], { tile: T.sherwaniRack, cart: false, vendor: "Lehenga Wale" }],
      [["tempered-glass", "phone-covers", "mobile-accessories", "earphones", "electronics"], gaffar],
    ],
    signature: ["wedding-wear", "sherwani", "tempered-glass", "phone-covers"],
    clutter: [T.priceBoard],
    locals: ["aspirant"],
    welcome: "Karol Bagh: shaadi ki shopping yahin se shuru, yahin khatam.",
  },
  lajpat: {
    id: "lajpat",
    floor: null,
    awnings: [T.stallPink, T.stallYellow, T.awningWedding, T.stallGreen],
    goods: [
      [["suits-salwar"], { tile: T.suitBolts, cart: false, vendor: "Suit Wale" }],
      [["lehenga"], lehenga],
      [["mehendi"], { tile: T.mehendiStool, cart: true, vendor: "Mehendi Artist" }],
      [["dahi-bhalle"], { tile: T.dahiBhalleCart, cart: true, vendor: "Dahi Bhalle Wala" }],
      [["jewellery-oxidised"], jhumkas],
    ],
    signature: ["suits-salwar", "mehendi", "dahi-bhalle"],
    clutter: [T.priceBoard],
    locals: ["punjabi-aunty"],
    welcome: "Lajpat: suit, mehendi, dahi bhalle. Is order mein.",
  },
  "chandni-chowk": {
    id: "chandni-chowk",
    floor: T.marketFloorStone,
    awnings: [T.awningSaffron, T.awningSaffron, T.stallRed, T.stallYellow, T.tarpRoof],
    goods: [
      [["spices", "herbs"], { tile: T.spiceMounds, cart: false, vendor: "Khari Baoli Masale" }],
      [["dry-fruits"], { tile: T.dryFruitSacks, cart: false, vendor: "Khari Baoli Masale" }],
      [["silver-jewellery"], { tile: T.silverCounter, cart: false, vendor: "Chandi Wale" }],
      [["zari-trim", "saree-falls", "tassels", "lace"], { tile: T.kinariReels, cart: false, vendor: "Kinari Wala" }],
      [["parathas"], { tile: T.parathaTawa, cart: true, vendor: "Paranthe Wala" }],
      [["jalebi", "sweets"], { tile: T.jalebiKadhai, cart: true, vendor: "Jalebi Halwai" }],
    ],
    signature: ["spices", "silver-jewellery", "zari-trim", "parathas", "jalebi"],
    clutter: [T.loadedThela, T.sackPile],
    locals: ["rickshaw-wallah", "porter"],
    welcome: "Purani Dilli: galiyan tang, dil bade.",
  },
  janpath: {
    id: "janpath",
    floor: null,
    awnings: [T.awningFlags, T.stallPink, T.stallBlue, T.stallGreen],
    goods: [
      [["jhumkas", "jewellery-oxidised", "jewellery", "beads"], jhumkas],
      [["bags", "jholas", "tibetan-bags"], jholas],
      [["prayer-flags", "tibetan-handicrafts"], { tile: T.prayerFlagStall, cart: false, vendor: "Jhola Wala" }],
    ],
    signature: ["jhumkas", "bags", "tibetan-bags", "prayer-flags"],
    clutter: [T.bagStack],
    locals: [],
    welcome: "Janpath: jhumke, jhole, aur 'last price, madam'.",
  },
  "nehru-place": {
    id: "nehru-place",
    floor: null,
    awnings: [T.stallBlue, T.stallGreen, T.tarpRoof],
    goods: [
      [["laptops", "refurbished-laptops"], { tile: T.laptopCounter, cart: false, vendor: "Laptop Wale" }],
      [["keyboards"], { tile: T.refurbStack, cart: false, vendor: "Laptop Wale" }],
      [["laptop-repair", "printer", "software"], { tile: T.repairBench, cart: false, vendor: "Repair Wala" }],
    ],
    signature: ["laptops", "laptop-repair", "refurbished-laptops"],
    clutter: [T.refurbStack, T.boxes],
    locals: ["techie"],
    welcome: "Nehru Place: jo kahin nahi milta, yahan teesri manzil pe milta hai.",
  },
  atta: {
    id: "atta",
    floor: null,
    awnings: [T.stallRed, T.stallYellow, T.stallGreen, T.stallBlue],
    goods: [[["kurtis", "clothes"], { tile: T.kurtiRack, cart: false, vendor: "Kurti Wali" }]],
    signature: ["kurtis"],
    clutter: [],
    locals: [],
    welcome: "Atta Market: Noida ka apna Sarojini.",
  },
  galleria: {
    id: "galleria",
    floor: T.marketFloorTile,
    awnings: [T.stallGreen, T.stallBlue],
    goods: [[["cafes", "bakery"], { tile: T.cafeParasol, cart: true, vendor: "Galleria Cafe" }]],
    signature: ["cafes"],
    clutter: [],
    locals: ["techie"],
    welcome: "Galleria: fixed price, free people-watching.",
  },
};

/** Which markets wear which style. Every Old Delhi bazaar shares Chandni Chowk's. */
const STYLE_OF: Readonly<Record<string, BazaarStyleId>> = {
  "sarojini-nagar-market": "sarojini",
  "karol-bagh-ajmal-khan-road": "karol-bagh",
  "gaffar-market": "karol-bagh",
  "lajpat-nagar-central-market": "lajpat",
  "chandni-chowk-main": "chandni-chowk",
  "kinari-bazaar": "chandni-chowk",
  "dariba-kalan": "chandni-chowk",
  "paranthe-wali-gali": "chandni-chowk",
  "khari-baoli": "chandni-chowk",
  "nai-sarak": "chandni-chowk",
  "bhagirath-palace": "chandni-chowk",
  "chawri-bazaar": "chandni-chowk",
  "meena-bazaar-jama-masjid": "chandni-chowk",
  "janpath-market": "janpath",
  "tibetan-market-janpath": "janpath",
  "nehru-place-market": "nehru-place",
  "atta-market-noida": "atta",
  "galleria-market-gurugram": "galleria",
};

/** A market's style, or null for the plain bazaar look. */
export function bazaarStyle(marketId: string): BazaarStyle | null {
  const id = STYLE_OF[marketId];
  return id ? BAZAAR_STYLES[id] : null;
}

/** The market ids wearing a style, for tests and tools. */
export const STYLED_MARKETS: readonly string[] = Object.keys(STYLE_OF);

/** True when a stall type is matched by `words` (exactly, or as `<word>-...`). */
export function matchesType(words: readonly string[], type: string): boolean {
  return words.some((w) => type === w || type.startsWith(`${w}-`));
}

/** A style's own goods for a stall type, or null when the plain bazaar's table decides. */
export function styledGoods(style: BazaarStyle | null, type: string): Goods | null {
  if (!style) return null;
  for (const [words, goods] of style.goods) if (matchesType(words, type)) return goods;
  return null;
}
