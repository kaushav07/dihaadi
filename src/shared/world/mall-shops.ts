import type { Mall, MallSize } from "../schema/world";
import { matchBrandKey } from "./brands";
import { type Rng, seededRng } from "./random";

/**
 * What is in a mall, shop by shop: which brands have fronts on which floor, which are open,
 * the food court counters, and the multiplex. Pure and seeded by the mall's id, so the map
 * (shop fronts) and the server (what can be bought) always agree.
 */

/** What a mall shop sells; picks its menu. */
export type MallShopCategory =
  | "department"
  | "fashion"
  | "ethnic"
  | "footwear"
  | "sports"
  | "electronics"
  | "eyewear"
  | "watches"
  | "beauty"
  | "toys"
  | "gifts"
  | "books"
  | "hypermarket"
  | "luxury"
  | "gaming"
  | "coaching"
  | "bar"
  | "food"
  | "cafe"
  | "multiplex"
  | "snacks";

/** One shop front: `x` and `w` are its tiles across the band. Closed ones are shutters. */
export type MallShop = {
  name: string;
  category: MallShopCategory;
  open: boolean;
  anchor: boolean;
  x: number;
  w: number;
};

/** A mall's shops: floors of bands of fronts, the food court, and the cinema counters. */
export type MallPlan = {
  floors: MallShop[][][];
  food: MallShop[];
  /** The box office and the snack counter, or null when the mall has no multiplex. */
  cinema: { name: string; open: boolean; boxOffice: MallShop; snacks: MallShop } | null;
};

/** How wide a mall's floor is inside its walls; the map is two wider. */
export const MALL_INNER_WIDTH = 38;

/** Bands of shops per floor, by size. */
const FLOORS: Record<MallSize, number[]> = { neighbourhood: [1], large: [1, 1], mega: [2, 2, 1] };
const FOOD_COUNTERS: Record<MallSize, number> = { neighbourhood: 3, large: 5, mega: 6 };
const ANCHOR_W = 8;
const SHOP_W = 5;
const COUNTER_W = 4;

/** Category by brand key (compacted, as in brands.ts); the longest matching key wins. */
const CATEGORY: Record<string, MallShopCategory> = {
  lifestyle: "department",
  shoppersstop: "department",
  pantaloons: "department",
  max: "department",
  westside: "department",
  marksspencer: "department",
  central: "department",
  zara: "fashion",
  hm: "fashion",
  uniqlo: "fashion",
  mango: "fashion",
  levis: "fashion",
  allensolly: "fashion",
  peterengland: "fashion",
  vanheusen: "fashion",
  jackjones: "fashion",
  only: "fashion",
  veromoda: "fashion",
  uspoloassn: "fashion",
  mufti: "fashion",
  spykar: "fashion",
  beinghuman: "fashion",
  boutique: "fashion",
  manyavar: "ethnic",
  biba: "ethnic",
  fabindia: "ethnic",
  wforwoman: "ethnic",
  bata: "footwear",
  metroshoes: "footwear",
  woodland: "footwear",
  liberty: "footwear",
  puma: "sports",
  adidas: "sports",
  nike: "sports",
  decathlon: "sports",
  skechers: "sports",
  croma: "electronics",
  reliancedigital: "electronics",
  mistore: "electronics",
  boat: "electronics",
  samsung: "electronics",
  mobile: "electronics",
  lenskart: "eyewear",
  titaneye: "eyewear",
  titan: "watches",
  fastrack: "watches",
  nykaa: "beauty",
  sephora: "beauty",
  bathbodyworks: "beauty",
  thebodyshop: "beauty",
  forestessentials: "beauty",
  hamleys: "toys",
  archies: "gifts",
  chumbak: "gifts",
  miniso: "gifts",
  crossword: "books",
  bigbazaar: "hypermarket",
  foodbazaar: "hypermarket",
  spencers: "hypermarket",
  louisvuitton: "luxury",
  gucci: "luxury",
  burberry: "luxury",
  armani: "luxury",
  timezone: "gaming",
  smaaash: "gaming",
  adventureisland: "gaming",
  funcity: "gaming",
  coaching: "coaching",
  ielts: "coaching",
  classes: "coaching",
  tutorials: "coaching",
  pub: "bar",
  lordofthedrinks: "bar",
  beercafe: "bar",
  social: "bar",
  hardrockcafe: "bar",
  burmaburma: "food",
  mcdonalds: "food",
  kfc: "food",
  dominos: "food",
  burgerking: "food",
  subway: "food",
  haldirams: "food",
  bikanervala: "food",
  wowmomo: "food",
  sagarratna: "food",
  pizzahut: "food",
  tacobell: "food",
  biryaniblues: "food",
  theobroma: "food",
  starbucks: "cafe",
  cafecoffeeday: "cafe",
  chaayos: "cafe",
  bluetokai: "cafe",
  dunkin: "cafe",
  barista: "cafe",
};
const CATEGORY_KEYS = Object.keys(CATEGORY);

/** Lower-case letters and digits only, as brand keys are. */
function key(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9 ]/g, "");
}

/** The category of a shop by its name; anything unknown is fashion, as most of a mall is. */
export function categoryOf(name: string): MallShopCategory {
  const k = matchBrandKey(key(name), CATEGORY_KEYS);
  return (k ? CATEGORY[k] : undefined) ?? "fashion";
}

/** Data words that are not shops but say what kind of shops a mall has. */
const KINDS: Record<string, string[]> = {
  "Food hall": [],
  "Factory outlets": ["Puma Outlet", "Levi's Outlet", "Adidas Outlet", "Nike Factory Store", "US Polo Assn. Outlet"],
  Pubs: ["Downtown Pub", "Striker Pub", "Lord of the Drinks", "Beer Cafe"],
  "Coaching centres": ["Bright Future IELTS", "Aim High Classes", "Sharma Tutorials", "Career Point Coaching"],
  Boutiques: ["Kavya Boutique", "Studio Zari Boutique", "Label Nidhi Boutique"],
};

const FILL = [
  "Westside",
  "Max",
  "Pantaloons",
  "Levi's",
  "Allen Solly",
  "Peter England",
  "Van Heusen",
  "Biba",
  "W for Woman",
  "FabIndia",
  "Manyavar",
  "Jack & Jones",
  "Only",
  "Vero Moda",
  "US Polo Assn.",
  "Mufti",
  "Spykar",
  "Being Human",
  "Bata",
  "Metro Shoes",
  "Woodland",
  "Skechers",
  "Puma",
  "Adidas",
  "Croma",
  "Reliance Digital",
  "Mi Store",
  "boAt",
  "Lenskart",
  "Titan Eye+",
  "Titan",
  "Fastrack",
  "Nykaa",
  "Bath & Body Works",
  "The Body Shop",
  "Archies",
  "Chumbak",
  "Miniso",
  "Hamleys",
  "Crossword",
];
const FOOD_FILL = [
  "McDonald's",
  "KFC",
  "Domino's",
  "Burger King",
  "Subway",
  "Haldiram's",
  "Bikanervala",
  "Wow! Momo",
  "Sagar Ratna",
  "Pizza Hut",
  "Taco Bell",
  "Biryani Blues",
  "Chaayos",
  "Theobroma",
];
/** The one shop that keeps a dead mall's lights on. */
const SURVIVOR = "Mobile Cover & Repair";

/** Shops that closed in real life; their fronts stay as shutters even in a busy mall. */
const GONE = /big bazaar|food bazaar/i;

/** The odds a front is open, by the mall's status. */
const OPEN_ODDS = { open: 0.94, dying: 0.4, dead: 0 } as const;

/** Tiles kept open at one end of every band, so people can walk past the shops to the next floor. */
export const PASSAGE = 3;

/**
 * Packs shops left to right in a band: anchors 8 wide, others 5, a pillar between, leaving a
 * passage of at least {@link PASSAGE} tiles at the left or the right end. `take` gives the next
 * name (undefined when there are no more) and `back` returns one that did not fit.
 */
function band(
  take: () => { name: string; anchor: boolean } | undefined,
  back: () => void,
  rng: Rng,
  openOdds: number,
): MallShop[] {
  const out: MallShop[] = [];
  const left = rng.chance(0.5);
  let x = left ? 1 + PASSAGE : 1;
  const end = left ? MALL_INNER_WIDTH : MALL_INNER_WIDTH - PASSAGE;
  for (;;) {
    const next = take();
    if (!next) break;
    const w = next.anchor ? ANCHOR_W : SHOP_W;
    if (x + w - 1 > end) {
      back();
      if (next.anchor) continue;
      break;
    }
    const open = !GONE.test(next.name) && rng.chance(next.anchor ? Math.min(1, openOdds + 0.3) : openOdds);
    out.push({ name: next.name, category: categoryOf(next.name), open, anchor: next.anchor, x, w });
    x += w + 1;
  }
  return out;
}

const plans = new Map<string, MallPlan>();

export function mallPlan(mall: Mall): MallPlan {
  const cached = plans.get(mall.id);
  if (cached) return cached;
  const rng = seededRng(`mall-shops:${mall.id}`);
  const odds = OPEN_ODDS[mall.status];
  const isFood = (n: string) => ["food", "cafe"].includes(categoryOf(n));
  const named = [...mall.anchors, ...mall.brands];
  const extra = named.flatMap((n) => KINDS[n] ?? []);
  const own = named.filter((n) => !(n in KINDS) && !isFood(n));
  const anchors = new Set(mall.anchors);
  const used = new Set<string>();
  const queue = [
    ...own.map((name) => ({ name, anchor: anchors.has(name) && categoryOf(name) !== "coaching" })),
    ...extra.map((name) => ({ name, anchor: false })),
    ...rng.shuffle(FILL).map((name) => ({ name, anchor: false })),
  ];
  let n = 0;
  let last: { name: string; anchor: boolean } | undefined;
  const take = () => {
    while (n < queue.length) {
      const next = queue[n++] as { name: string; anchor: boolean };
      if (!used.has(next.name)) {
        used.add(next.name);
        last = next;
        return next;
      }
    }
    return undefined;
  };
  // A shop that did not fit waits for the next band.
  const skipped: { name: string; anchor: boolean }[] = [];
  const back = () => {
    if (last) skipped.push(last);
  };
  const floors = FLOORS[mall.size].map((bands) =>
    Array.from({ length: bands }, () => {
      for (const s of skipped.splice(0).reverse()) {
        used.delete(s.name);
        queue.splice(n, 0, s);
      }
      return band(take, back, rng, odds);
    }),
  );
  // A dead mall still has one shop with its lights on.
  if (mall.status === "dead") {
    const first = floors[0]?.[0]?.[0];
    if (first) Object.assign(first, { name: SURVIVOR, category: "electronics", open: true, anchor: false });
  }

  const foodNames = [...named.filter(isFood), ...rng.shuffle(FOOD_FILL)].filter((v, i, a) => a.indexOf(v) === i);
  const food: MallShop[] = [];
  const counters = FOOD_COUNTERS[mall.size];
  const step = Math.floor(MALL_INNER_WIDTH / counters);
  for (let k = 0; k < counters; k++) {
    const name = foodNames[k] as string;
    const open = mall.foodCourt && mall.status !== "dead" && (mall.status === "open" || k < 2);
    food.push({ name, category: categoryOf(name), open, anchor: false, x: 1 + k * step + 1, w: COUNTER_W });
  }

  let cinema: MallPlan["cinema"] = null;
  if (mall.multiplex) {
    const open = mall.status !== "dead";
    const counter = (name: string, category: MallShopCategory): MallShop => ({
      name,
      category,
      open,
      anchor: false,
      x: 0,
      w: 1,
    });
    cinema = {
      name: mall.multiplex,
      open,
      boxOffice: counter(`${mall.multiplex} Box Office`, "multiplex"),
      snacks: counter(`${mall.multiplex} Snacks`, "snacks"),
    };
  }
  const plan = { floors, food, cinema };
  plans.set(mall.id, plan);
  return plan;
}

/** Every open counter in a mall, the shops the Player can buy from. */
export function openMallShops(mall: Mall): MallShop[] {
  const plan = mallPlan(mall);
  const all = [...plan.floors.flat(2), ...plan.food];
  if (plan.cinema) all.push(plan.cinema.boxOffice, plan.cinema.snacks);
  return all.filter((s) => s.open);
}

/** A mall counter's shop id: `mall:<mall id>/<shop name>`. */
export function mallShopId(mallId: string, shop: string): string {
  return `mall:${mallId}/${shop}`;
}

/** The box office's shop id, `cinema:<mall id>`: it opens the cinema's own counter, not a menu. */
export function cinemaShopId(mallId: string): string {
  return `cinema:${mallId}`;
}
