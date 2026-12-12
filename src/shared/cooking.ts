import { seededRng } from "./world/random";

/**
 * Cooking at home. Sabzi comes from the thela in the lane at this month's mandi rates, dal,
 * rice, poha and atta from the kirana; packs open into the kitchen's pantry as portions, and a
 * dish takes its portions and World Clock minutes (three whistles of the cooker) before it is
 * ready in the bag. A small cooking skill makes the outcome better. A plate costs ₹20-50,
 * against ₹150-300 on Zwiggy. Pure; prices are Delhi 2025-26 retail.
 */

export type Ingredient = "aloo" | "pyaaz" | "tamatar" | "arhar-dal" | "rajma" | "chawal" | "poha" | "atta" | "maggi";

/** What opening a pack in the bag puts in the pantry: which ingredient, how many portions. */
export const PACKS: Readonly<Record<string, { ingredient: Ingredient; portions: number }>> = {
  aloo: { ingredient: "aloo", portions: 5 },
  pyaaz: { ingredient: "pyaaz", portions: 8 },
  tamatar: { ingredient: "tamatar", portions: 8 },
  "arhar-dal": { ingredient: "arhar-dal", portions: 10 },
  rajma: { ingredient: "rajma", portions: 8 },
  chawal: { ingredient: "chawal", portions: 30 },
  "mall-rice": { ingredient: "chawal", portions: 30 },
  poha: { ingredient: "poha", portions: 5 },
  atta: { ingredient: "atta", portions: 25 },
  maggi: { ingredient: "maggi", portions: 1 },
};

export const INGREDIENT_LABEL: Record<Ingredient, string> = {
  aloo: "Aloo",
  pyaaz: "Pyaaz",
  tamatar: "Tamatar",
  "arhar-dal": "Arhar dal",
  rajma: "Rajma",
  chawal: "Chawal",
  poha: "Poha",
  atta: "Atta",
  maggi: "Maggi",
};

/**
 * The sabziwala's price per kg in each month (January first): aloo is cheapest when the new crop
 * comes in (February-March), pyaaz climbs before the kharif crop (September-November), tamatar
 * shoots up in the monsoon (June-August).
 */
export const SABZI_PRICES: Readonly<Record<"aloo" | "pyaaz" | "tamatar", readonly number[]>> = {
  aloo: [25, 22, 20, 22, 25, 28, 30, 32, 35, 40, 38, 30],
  pyaaz: [40, 35, 30, 28, 30, 32, 35, 40, 50, 60, 55, 45],
  tamatar: [25, 20, 20, 25, 35, 50, 70, 60, 45, 50, 40, 30],
};

/** The thela's price for an item this month (1-12), or null if it is not seasonal sabzi. */
export function sabziPrice(itemId: string, month: number): number | null {
  const prices = SABZI_PRICES[itemId as keyof typeof SABZI_PRICES];
  return prices ? (prices[(month - 1 + 12) % 12] as number) : null;
}

export type DishId = "maggi" | "poha" | "dal-chawal" | "aloo-paratha" | "rajma-chawal";

export type Dish = {
  id: DishId;
  name: string;
  emoji: string;
  needs: Partial<Record<Ingredient, number>>;
  /** World Clock minutes from the stove to the plate. */
  minutes: number;
  /** Bhookh and Energy for a dish cooked just right. */
  bhookh: number;
  energy: number;
  /** Skill points it teaches. */
  xp: number;
};

export const DISHES: readonly Dish[] = [
  { id: "maggi", name: "Maggi", emoji: "🍜", needs: { maggi: 1 }, minutes: 10, bhookh: 30, energy: 5, xp: 1 },
  { id: "poha", name: "Poha", emoji: "🥣", needs: { poha: 1, pyaaz: 1 }, minutes: 20, bhookh: 40, energy: 8, xp: 2 },
  {
    id: "dal-chawal",
    name: "Dal-chawal",
    emoji: "🍛",
    needs: { "arhar-dal": 1, chawal: 1, pyaaz: 1, tamatar: 1 },
    minutes: 45,
    bhookh: 60,
    energy: 10,
    xp: 3,
  },
  {
    id: "aloo-paratha",
    name: "Aloo paratha",
    emoji: "🫓",
    needs: { atta: 1, aloo: 1 },
    minutes: 40,
    bhookh: 60,
    energy: 10,
    xp: 3,
  },
  {
    id: "rajma-chawal",
    name: "Rajma-chawal",
    emoji: "🍲",
    needs: { rajma: 1, chawal: 1, pyaaz: 1, tamatar: 1 },
    minutes: 90,
    bhookh: 70,
    energy: 12,
    xp: 4,
  },
];

export function dish(id: string): Dish | undefined {
  return DISHES.find((d) => d.id === id);
}

export type Kitchen = {
  /** Portions in the pantry, by ingredient. */
  pantry: Partial<Record<Ingredient, number>>;
  /** Cooking skill points. */
  xp: number;
  /** Dishes cooked, ever. */
  cooked: number;
};

export const newKitchen = (): Kitchen => ({ pantry: {}, xp: 0, cooked: 0 });

/** Skill points for each level, 1 to 5. */
const LEVELS = [0, 5, 15, 30, 50];

export function cookLevel(xp: number): number {
  return LEVELS.filter((n) => xp >= n).length;
}

/** Points to the next level, or null at the top. */
export function nextLevelAt(xp: number): number | null {
  return LEVELS.find((n) => n > xp) ?? null;
}

export type Tier = 0 | 1 | 2 | 3;
export const TIERS: readonly { label: string; mult: number }[] = [
  { label: "Thoda jal gaya", mult: 0.75 },
  { label: "Theek bana", mult: 1 },
  { label: "Mast bana", mult: 1.15 },
  { label: "Bilkul Maa ke haath jaisa", mult: 1.3 },
];

/** How a dish turns out: a seeded roll, nudged up by skill. Level 1 burns about one in four. */
export function cookTier(level: number, seed: string): Tier {
  const roll = seededRng(`cook|${seed}`).next() + (level - 1) * 0.12;
  if (roll < 0.25) return 0;
  if (roll < 0.75) return 1;
  if (roll < 1.05) return 2;
  return 3;
}

/** A packed item in the bag the cook may open. */
export type BagPack = { id: string; itemId: string };

export type CookPlan =
  | { ok: true; opened: string[]; pantry: Partial<Record<Ingredient, number>> }
  | { ok: false; missing: Ingredient[] };

/**
 * What cooking `d` takes: portions from the pantry first, then packs from the bag opened as
 * needed (a 5 kg atta bag opens into 25 portions; what is left stays in the pantry).
 */
export function planCook(d: Dish, pantry: Partial<Record<Ingredient, number>>, bag: readonly BagPack[]): CookPlan {
  const left = { ...pantry };
  const opened: string[] = [];
  const missing: Ingredient[] = [];
  for (const [ing, n] of Object.entries(d.needs) as [Ingredient, number][]) {
    for (const pack of bag) {
      if ((left[ing] ?? 0) >= n) break;
      if (opened.includes(pack.id) || PACKS[pack.itemId]?.ingredient !== ing) continue;
      opened.push(pack.id);
      left[ing] = (left[ing] ?? 0) + (PACKS[pack.itemId]?.portions ?? 0);
    }
    if ((left[ing] ?? 0) < n) missing.push(ing);
    else left[ing] = (left[ing] ?? 0) - n;
  }
  if (missing.length > 0) return { ok: false, missing };
  const cleaned = Object.fromEntries(Object.entries(left).filter(([, v]) => (v ?? 0) > 0));
  return { ok: true, opened, pantry: cleaned };
}

/** A cooked dish in the bag is `ghar:<dish>:<tier>`. */
export const GHAR_PREFIX = "ghar:";

export const cookedId = (d: DishId, tier: Tier) => `${GHAR_PREFIX}${d}:${tier}`;

/** A home-cooked plate in the bag: what it is, and what eating it does. */
export function cookedThing(itemId: string) {
  if (!itemId.startsWith(GHAR_PREFIX)) return undefined;
  const [id, t] = itemId.slice(GHAR_PREFIX.length).split(":");
  const d = dish(id ?? "");
  const tier = Number(t);
  const look = TIERS[tier];
  if (!d || !look || !Number.isInteger(tier)) return undefined;
  return {
    name: `${d.name} (ghar ka, ${look.label.toLowerCase()})`,
    emoji: d.emoji,
    kind: "food" as const,
    bhookh: Math.min(100, Math.round(d.bhookh * look.mult)),
    energy: Math.round(d.energy * look.mult),
    minutes: 15,
  };
}

/** Rough price of the portions in a plate, this month: for showing how cheap home food is. */
export function plateCost(d: Dish, month: number): number {
  const packPrice: Record<Ingredient, number> = {
    aloo: sabziPrice("aloo", month) ?? 30,
    pyaaz: sabziPrice("pyaaz", month) ?? 40,
    tamatar: sabziPrice("tamatar", month) ?? 40,
    "arhar-dal": 170,
    rajma: 160,
    chawal: 300,
    poha: 40,
    atta: 270,
    maggi: 14,
  };
  let total = 0;
  for (const [ing, n] of Object.entries(d.needs) as [Ingredient, number][]) {
    const pack = Object.entries(PACKS).find(([id, p]) => p.ingredient === ing && id !== "mall-rice")?.[1];
    total += (packPrice[ing] / (pack?.portions ?? 1)) * n;
  }
  return Math.round(total);
}
