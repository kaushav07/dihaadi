import { festivalsOn } from "../seasons/festivals";
import { type Season, seasonOf } from "../seasons/season";
import type { GameDay } from "../seasons/weather";
import { seededRng } from "../world/random";

/**
 * Side hustles, on top of (or instead of) a Job: tuition for the neighbours' kids on weekday
 * evenings, Instaglam reels shot at Delhi's landmarks, and a weekend stall at a crafts bazaar.
 * Pure and seeded; the Worker checks the place and the hour, takes the Energy and moves the money.
 */

// ---- Tuition ----

export type Student = {
  id: string;
  name: string;
  /** "Class 7 · Maths". */
  subject: string;
  /** The monthly fee the parents agreed, in rupees. */
  fee: number;
  /** How happy the parents are, 0 to 5. Low and the kid leaves; full and they tell the neighbours. */
  satisfaction: number;
};

export type Tuition = {
  students: Student[];
  /** Evening classes held this game month. */
  sessions: number;
  /** The game day (`y-m-d`) of the last class. */
  lastDay: string | null;
  /** Students ever taken, which picks the next one. */
  taken: number;
};

export const TUITION = {
  maxStudents: 3,
  /** Classes a month the parents expect for the full fee. */
  expected: 4,
  energy: 15,
  /** Weekday evenings, from 4 pm to 9 pm on the World Clock. */
  from: 16,
  to: 21,
  startSatisfaction: 3,
} as const;

const KIDS = [
  { name: "Bunty", parent: "Sharma ji" },
  { name: "Pinky", parent: "Verma aunty" },
  { name: "Golu", parent: "Gupta ji" },
  { name: "Chinki", parent: "Malhotra aunty" },
  { name: "Aarav", parent: "Khanna sir" },
  { name: "Ishita", parent: "Bansal aunty" },
  { name: "Monu", parent: "Yadav ji" },
  { name: "Tanya", parent: "Arora aunty" },
  { name: "Kabir", parent: "Siddiqui sahab" },
  { name: "Simran", parent: "Gill aunty" },
] as const;
const SUBJECTS = ["Maths", "Science", "English", "Maths + Science"] as const;

/** The next neighbour's kid looking for tuition: fee ₹3,000 to ₹6,000 a month, by class. */
export function nextStudent(playerId: string, taken: number): Student {
  const rng = seededRng(`tuition:${playerId}:${taken}`);
  const kid = KIDS[(taken + rng.int(0, KIDS.length - 1)) % KIDS.length] as (typeof KIDS)[number];
  const grade = rng.int(4, 10);
  const subject = rng.pick(SUBJECTS);
  // Older kids and two subjects cost more: ₹3,000 for Class 4 up to ₹6,000.
  const fee = Math.min(6_000, 3_000 + Math.round(((grade - 4) * 400 + (subject.includes("+") ? 800 : 0)) / 500) * 500);
  return {
    id: `kid-${taken}`,
    name: `${kid.name} (${kid.parent} ka/ki)`,
    subject: `Class ${grade} · ${subject}`,
    fee,
    satisfaction: TUITION.startSatisfaction,
  };
}

export const NEW_TUITION: Tuition = { students: [], sessions: 0, lastDay: null, taken: 0 };

/** Whether an evening class can start now: Monday to Friday, 4 pm to 9 pm. */
export function tuitionHour(weekday: number, hour: number): boolean {
  return weekday >= 1 && weekday <= 5 && hour >= TUITION.from && hour < TUITION.to;
}

export type TuitionMonth = {
  tuition: Tuition;
  /** Fees paid, one line per kid. */
  fees: { amount: number; note: string }[];
  /** What the parents said. */
  notes: string[];
};

/**
 * Settles the month's tuition: each kid's fee for the classes held (all of it at four or more),
 * the parents' mood, a kid leaving when they are unhappy and a new one coming by word of mouth
 * when they are delighted.
 */
export function settleTuition(t: Tuition, playerId: string): TuitionMonth {
  const fees: TuitionMonth["fees"] = [];
  const notes: string[] = [];
  const held = Math.min(t.sessions, TUITION.expected);
  const delta = t.sessions >= TUITION.expected ? 1 : t.sessions * 2 >= TUITION.expected ? 0 : -1;
  const kept: Student[] = [];
  for (const s of t.students) {
    const amount = Math.round((s.fee * held) / TUITION.expected);
    if (amount > 0) fees.push({ amount, note: `Tuition fee: ${s.name.split(" (")[0]} (${s.subject})` });
    const satisfaction = Math.max(0, Math.min(5, s.satisfaction + delta));
    if (satisfaction <= 1) {
      notes.push(`${s.name.split(" (")[0]} won't come next month. "Beta, classes hi nahi hoti thi."`);
      continue;
    }
    kept.push({ ...s, satisfaction });
  }
  let taken = t.taken;
  const happy = kept.some((s) => s.satisfaction >= 5);
  if (happy && kept.length < TUITION.maxStudents) {
    const kid = nextStudent(playerId, taken);
    taken++;
    kept.push(kid);
    notes.push(`Word got around the colony: ${kid.name.split(" (")[0]} joins your evening batch (${kid.subject}).`);
  }
  return { tuition: { ...t, students: kept, sessions: 0, taken }, fees, notes };
}

// ---- Instaglam reels ----

export type Reels = {
  followers: number;
  posts: number;
  lastDay: string | null;
  lastSpot: string | null;
  /** Follower milestones whose brand deal has been paid. */
  deals: number[];
};

export const NEW_REELS: Reels = { followers: 0, posts: 0, lastDay: null, lastSpot: null, deals: [] };
export const REEL_ENERGY = 10;

export type Spot = { id: string; name: string; places: readonly string[]; boost: number; caption: string };

/** Where reels get shot: a place key is a metro station, a hub or an Area. */
export const SPOTS: readonly Spot[] = [
  {
    id: "india-gate",
    name: "India Gate",
    places: ["station:central-secretariat", "station:khan-market", "station:lok-kalyan-marg"],
    boost: 1.2,
    caption: "Golden hour at India Gate 🇮🇳 #DilliDiShaam",
  },
  {
    id: "hauz-khas",
    name: "Hauz Khas fort & lake",
    places: ["station:hauz-khas", "area:hauz-khas", "station:green-park"],
    boost: 1.1,
    caption: "Ruins, ducks and cold coffee at HKV ✨ #HauzKhas",
  },
  {
    id: "cp",
    name: "Connaught Place",
    places: ["hub:connaught-place", "station:rajiv-chowk", "station:barakhambha-road", "station:janpath"],
    boost: 1,
    caption: "Inner Circle walk, white pillars, one kulhad chai ☕ #CP",
  },
];

export function spotAt(placeKey: string): Spot | null {
  return SPOTS.find((s) => s.places.includes(placeKey)) ?? null;
}

/** Brand deals that come at follower milestones (original brands). */
export const BRAND_DEALS: readonly { followers: number; brand: string; pay: number }[] = [
  { followers: 1_000, brand: "Kadak Chai Co.", pay: 2_000 },
  { followers: 5_000, brand: "Chatpata Namkeen", pay: 6_000 },
  { followers: 10_000, brand: "Jhakaas Phones", pay: 12_000 },
  { followers: 25_000, brand: "Ghoomo Travels", pay: 25_000 },
  { followers: 50_000, brand: "Nikhaar Skincare", pay: 50_000 },
  { followers: 100_000, brand: "Sair-Sapaata Holidays", pay: 1_00_000 },
];

export type Shot = {
  reels: Reels;
  gained: number;
  viral: boolean;
  /** Brand deals the new count reached. */
  deals: { followers: number; brand: string; pay: number }[];
};

/**
 * One reel: followers grow on a seeded curve (a base, plus a share of the audience you have,
 * thinning out towards two million), less for the same spot twice running, now and then viral.
 */
export function shootReel(reels: Reels, spot: Spot, playerId: string, day: string): Shot {
  const rng = seededRng(`reel:${playerId}:${reels.posts}:${spot.id}`);
  const f = reels.followers;
  const base = 120 + f * 0.08;
  const fresh = reels.lastSpot === spot.id ? 0.6 : 1;
  const roll = 0.5 + rng.next();
  const viral = rng.chance(0.06);
  const room = Math.max(0, 1 - f / 2_000_000);
  const gained = Math.max(1, Math.round(base * spot.boost * fresh * roll * (viral ? 6 : 1) * room));
  const followers = f + gained;
  const deals = BRAND_DEALS.filter((d) => followers >= d.followers && !reels.deals.includes(d.followers));
  return {
    reels: {
      followers,
      posts: reels.posts + 1,
      lastDay: day,
      lastSpot: spot.id,
      deals: [...reels.deals, ...deals.map((d) => d.followers)],
    },
    gained,
    viral,
    deals,
  };
}

// ---- Weekend stall ----

export type StallItem = {
  id: string;
  name: string;
  /** Wholesale cost each, from Sadar Bazaar. */
  cost: number;
  /** Stall price each. */
  price: number;
  /** Pieces a usual day sells. */
  demand: number;
  /** Demand times this in a season. */
  seasons?: Partial<Record<Season, number>>;
  /** …or in the ten days up to a festival (festival ids, or "rakhi" for August). */
  festivals?: Record<string, number>;
};

export const STALL_ITEMS: readonly StallItem[] = [
  {
    id: "diyas",
    name: "Hand-painted diyas (set of 4)",
    cost: 60,
    price: 150,
    demand: 6,
    festivals: { diwali: 5, "bhai-dooj": 2, "karva-chauth": 2 },
  },
  { id: "dupattas", name: "Block-print dupattas", cost: 280, price: 600, demand: 4, festivals: { navratri: 1.5 } },
  { id: "jhumkas", name: "Oxidised jhumkas", cost: 90, price: 250, demand: 8, festivals: { "karva-chauth": 2 } },
  {
    id: "kites",
    name: "Patang + manjha",
    cost: 20,
    price: 50,
    demand: 5,
    festivals: { lohri: 5, independence: 4 },
  },
  { id: "gulal", name: "Herbal gulal packs", cost: 40, price: 100, demand: 1, festivals: { holi: 15 } },
  {
    id: "stoles",
    name: "Woollen stoles",
    cost: 350,
    price: 800,
    demand: 3,
    seasons: { winter: 2, summer: 0.2, monsoon: 0.3 },
  },
  { id: "rakhis", name: "Handmade rakhis", cost: 25, price: 80, demand: 1, festivals: { rakhi: 12 } },
];

export function stallItem(id: string): StallItem | undefined {
  return STALL_ITEMS.find((i) => i.id === id);
}

export type Market = { id: string; name: string; places: readonly string[]; fee: number; footfall: number };

export const MARKETS: readonly Market[] = [
  {
    id: "kala-haat",
    name: "Kala Haat crafts bazaar, INA",
    places: ["station:dilli-haat-ina"],
    fee: 1_500,
    footfall: 1.3,
  },
  {
    id: "itwaar-bazaar",
    name: "Itwaar Bazaar, Daryaganj",
    places: ["station:delhi-gate"],
    fee: 400,
    footfall: 0.9,
  },
];

export function marketAt(placeKey: string): Market | null {
  return MARKETS.find((m) => m.places.includes(placeKey)) ?? null;
}

export type Stall = { stock: Record<string, number>; lastDay: string | null; earned: number };
export const NEW_STALL: Stall = { stock: {}, lastDay: null, earned: 0 };
export const STALL_ENERGY = 25;
export const STOCK_MAX = 200;
/** Saturdays and Sundays, 11 am to 8 pm. */
export function stallHour(weekday: number, hour: number): boolean {
  return (weekday === 0 || weekday === 6) && hour >= 11 && hour < 20;
}

function shift(d: GameDay, days: number): GameDay {
  const t = new Date(Date.UTC(d.year, d.month - 1, d.day + days));
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

/** Festivals on `d` or in the ten days after it (plus Independence Day kites and August rakhis). */
export function festivalsAhead(d: GameDay): Set<string> {
  const ids = new Set<string>();
  for (let i = 0; i <= 10; i++) for (const f of festivalsOn(shift(d, i))) ids.add(f.festival.id);
  if (d.month === 8 && d.day <= 15) ids.add("independence");
  if (d.month === 8 || (d.month === 7 && d.day >= 25)) ids.add("rakhi");
  return ids;
}

/** How many times usual demand an item has on `d`. */
export function demandFactor(item: StallItem, d: GameDay): number {
  const ahead = festivalsAhead(d);
  let boost = 1;
  for (const [id, x] of Object.entries(item.festivals ?? {})) if (ahead.has(id)) boost = Math.max(boost, x);
  return (item.seasons?.[seasonOf(d)] ?? 1) * boost;
}

export type StallDay = {
  stall: Stall;
  sold: { id: string; name: string; qty: number; revenue: number }[];
  revenue: number;
};

/** A day at the stall: each item sells its demand for the day (seeded), up to the stock. */
export function runStall(stall: Stall, market: Market, d: GameDay, playerId: string): StallDay {
  const day = `${d.year}-${d.month}-${d.day}`;
  const rng = seededRng(`stall:${playerId}:${market.id}:${day}`);
  const stock = { ...stall.stock };
  const sold: StallDay["sold"] = [];
  for (const item of STALL_ITEMS) {
    const have = stock[item.id] ?? 0;
    const roll = 0.6 + rng.next() * 0.8;
    if (have <= 0) continue;
    const qty = Math.min(have, Math.round(item.demand * demandFactor(item, d) * market.footfall * roll));
    if (qty <= 0) continue;
    stock[item.id] = have - qty;
    if (stock[item.id] === 0) delete stock[item.id];
    sold.push({ id: item.id, name: item.name, qty, revenue: qty * item.price });
  }
  const revenue = sold.reduce((n, s) => n + s.revenue, 0);
  return { stall: { stock, lastDay: day, earned: stall.earned + revenue }, sold, revenue };
}

export type Hustles = { tuition: Tuition; reels: Reels; stall: Stall };
export const NEW_HUSTLES: Hustles = { tuition: NEW_TUITION, reels: NEW_REELS, stall: NEW_STALL };

/** `y-m-d` of a game day, as hustles key "once a day". */
export function dayKey(d: GameDay): string {
  return `${d.year}-${d.month}-${d.day}`;
}
