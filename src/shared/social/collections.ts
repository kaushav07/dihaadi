import { ncrMap } from "../map";
import { zoneById } from "../world/zones";

/**
 * Collecting Delhi: the "Dilli ka Khana" checklist (famous dishes at famous places, ticked when
 * eaten there), a metro-station collector per line, and mall, landmark and bazaar badges. Every
 * place named here is in `data/world` or the map (a test checks).
 */
export type Dish = {
  id: string;
  dish: string;
  emoji: string;
  /** Where, said simply. */
  spot: string;
  /** The counter it is eaten at: `outlet:<name>`, `vendor:<hawker>` or `street:<id>`. */
  shop: string;
  /** For a shop found all over (a hawker, a canteen): the street ids it counts in. Empty: anywhere. */
  at: readonly string[];
};

export const DISHES: readonly Dish[] = [
  {
    id: "chole-bhature",
    dish: "Chole bhature",
    emoji: "🫓",
    spot: "Sita Ram Diwan Chand, Paharganj side",
    shop: "outlet:Sita Ram Diwan Chand",
    at: [],
  },
  {
    id: "parathe",
    dish: "Rabri paratha",
    emoji: "🥞",
    spot: "Paranthe Wali Gali, Chandni Chowk",
    shop: "outlet:Paranthe Wali Gali",
    at: [],
  },
  {
    id: "lajpat-momos",
    dish: "Momos",
    emoji: "🥟",
    spot: "Dolma Aunty, Lajpat Nagar",
    shop: "outlet:Dolma Aunty Momos",
    at: [],
  },
  {
    id: "kulle",
    dish: "Kulle chaat",
    emoji: "🍉",
    spot: "Chawri Bazaar ke thele",
    shop: "vendor:Chaat Wala",
    at: ["chawri-bazaar", "chandni-chowk"],
  },
  {
    id: "dahi-bhalle",
    dish: "Dahi bhalle",
    emoji: "🥣",
    spot: "Natraj, Chandni Chowk",
    shop: "outlet:Natraj Dahi Bhalle Wala",
    at: [],
  },
  { id: "nihari", dish: "Nihari", emoji: "🍲", spot: "Karim's, Jama Masjid", shop: "outlet:Karim's", at: [] },
  {
    id: "rajma-chawal",
    dish: "Rajma chawal",
    emoji: "🍛",
    spot: "Office canteen (har Monday)",
    shop: "street:canteen",
    at: [],
  },
  {
    id: "chaat",
    dish: "Aloo chaat",
    emoji: "🥗",
    spot: "Atul Chaat Corner, Rajouri Garden",
    shop: "outlet:Atul Chaat Corner",
    at: [],
  },
  {
    id: "jalebi",
    dish: "Jalebi",
    emoji: "🍥",
    spot: "Old Famous Jalebi Wala, Dariba",
    shop: "outlet:Old Famous Jalebi Wala",
    at: [],
  },
  {
    id: "kulfi",
    dish: "Stuffed kulfi",
    emoji: "🍧",
    spot: "Kuremal Mohan Lal, Chawri Bazaar side",
    shop: "outlet:Kuremal Mohan Lal Kulfi Wale",
    at: [],
  },
  {
    id: "butter-chicken",
    dish: "Butter chicken",
    emoji: "🍗",
    spot: "Moti Mahal, Daryaganj",
    shop: "outlet:Moti Mahal Daryaganj",
    at: [],
  },
  {
    id: "chole-kulche",
    dish: "Chole kulche",
    emoji: "🫘",
    spot: "Lotan Kulche Wala, Chandni Chowk",
    shop: "outlet:Lotan Kulche Wala",
    at: [],
  },
  {
    id: "tikki",
    dish: "Aloo tikki",
    emoji: "🥔",
    spot: "Bittoo Tikki Wala, Kamla Nagar",
    shop: "outlet:Bittoo Tikki Wala",
    at: [],
  },
  {
    id: "kebab",
    dish: "Seekh kebab",
    emoji: "🍢",
    spot: "Bademiya, Delhi Gate",
    shop: "outlet:Bademiya Kebab",
    at: [],
  },
  {
    id: "coffee-house",
    dish: "Cold coffee",
    emoji: "☕",
    spot: "Indian Coffee House, CP",
    shop: "outlet:Indian Coffee House",
    at: [],
  },
  { id: "cutting-chai", dish: "Cutting chai", emoji: "🫖", spot: "Gali ki tapri", shop: "street:chai", at: [] },
  {
    id: "tilla-momos",
    dish: "Momos aur laphing",
    emoji: "🥟",
    spot: "Majnu ka Tilla ke thele",
    shop: "vendor:Momo Wala",
    at: ["vidhan-sabha"],
  },
  {
    id: "bengali-chaat",
    dish: "Papdi chaat",
    emoji: "🥗",
    spot: "Bengali Market ke thele",
    shop: "vendor:Chaat Wala",
    at: ["mandi-house"],
  },
  {
    id: "jama-kebab",
    dish: "Mutton seekh kebab",
    emoji: "🍢",
    spot: "Shahjahani Kabab Ghar, Jama Masjid",
    shop: "outlet:Shahjahani Kabab Ghar",
    at: [],
  },
];

const dishes = new Map(DISHES.map((d) => [d.id, d]));

export function dishById(id: string): Dish | undefined {
  return dishes.get(id);
}

/** The checklist dishes eating at `shop` in the street `streetId` ticks. */
export function dishesEatenAt(shop: string, streetId: string): Dish[] {
  return DISHES.filter((d) => d.shop === shop && (d.at.length === 0 || d.at.includes(streetId)));
}

/** What the Player has been to and eaten: place keys, Zone ids and dish ids. */
export type Stamps = { places: ReadonlySet<string>; zones: ReadonlySet<string>; dishes: ReadonlySet<string> };

export type Badge = {
  id: string;
  name: string;
  /** What to do. */
  todo: string;
  /** The title it earns. */
  title: string;
  reward: number;
  need: number;
  have: (s: Stamps) => number;
};

/** A line's badge needs this many of its stations (fewer on a short line). */
export const STATIONS_PER_LINE = 5;

const zoneCount = (s: Stamps, kind: "market" | "landmark" | "mall") =>
  [...s.zones].filter((id) => zoneById(id)?.kind === kind).length;

const lineBadges: Badge[] = ncrMap.lines
  .filter((l) => !l.branchOf)
  .map((line) => {
    const short = line.name.replace(/ Line$/, "");
    // A line's branches (Blue to Vaishali, Green to Kirti Nagar...) are part of it; a station shared by
    // two lines counts for both.
    const stations = [
      ...new Set([...line.stations, ...ncrMap.lines.filter((b) => b.branchOf === line.id).flatMap((b) => b.stations)]),
    ];
    return {
      id: `metro:${line.id}`,
      name: `${short} Line Collector`,
      todo: `${line.name} ke ${Math.min(STATIONS_PER_LINE, line.stations.length)} stations pe utro.`,
      title: `${short} Line ka Musafir`,
      reward: 50,
      need: Math.min(STATIONS_PER_LINE, line.stations.length),
      have: (s: Stamps) => stations.filter((id) => s.places.has(`station:${id}`)).length,
    };
  });

export const BADGES: readonly Badge[] = [
  {
    id: "khana",
    name: "Dilli ka Khana",
    todo: "Checklist ki 8 famous dishes khao, unki asli jagah pe.",
    title: "Khaata-Peeta Dilliwala",
    reward: 500,
    need: 8,
    have: (s) => DISHES.filter((d) => s.dishes.has(d.id)).length,
  },
  {
    id: "khana-all",
    name: "Poori Thaali",
    todo: "Checklist ki saari dishes khao.",
    title: "Dilli ka Pet",
    reward: 1000,
    need: DISHES.length,
    have: (s) => DISHES.filter((d) => s.dishes.has(d.id)).length,
  },
  ...lineBadges,
  {
    id: "metro-collector",
    name: "Metro Collector",
    todo: `${STATIONS_PER_LINE} lines ke badges poore karo.`,
    title: "Metro ka Raja",
    reward: 400,
    need: 5,
    have: (s) => lineBadges.filter((b) => b.have(s) >= b.need).length,
  },
  {
    id: "mall-hopper",
    name: "Mall Hopper",
    todo: "5 alag malls mein ghoomo (AC muft hai).",
    title: "Mall Hopper",
    reward: 300,
    need: 5,
    have: (s) => zoneCount(s, "mall"),
  },
  {
    id: "landmark-tourist",
    name: "Landmark Tourist",
    todo: "6 landmarks dekho: India Gate, Qutub, Lotus Temple...",
    title: "Dilli Darshan Tourist",
    reward: 300,
    need: 6,
    have: (s) => zoneCount(s, "landmark"),
  },
  {
    id: "bazaar-wala",
    name: "Bazaar Bargainer",
    todo: "5 bazaar ghoomo aur mol-bhaav seekho.",
    title: "Mol-Bhaav Master",
    reward: 200,
    need: 5,
    have: (s) => zoneCount(s, "market"),
  },
];

const badges = new Map(BADGES.map((b) => [b.id, b]));

export function badgeById(id: string): Badge | undefined {
  return badges.get(id);
}

/** The claim id a badge is stored under once its reward is taken. */
export function badgeClaimId(id: string): string {
  return `badge:${id}`;
}

export type BadgeView = Omit<Badge, "have"> & { have: number; met: boolean };

export function badgeViews(stamps: Stamps): BadgeView[] {
  return BADGES.map(({ have, ...b }) => {
    const n = Math.min(have(stamps), b.need);
    return { ...b, have: n, met: n >= b.need };
  });
}
