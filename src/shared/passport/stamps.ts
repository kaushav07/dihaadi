import { REAL_DAY_MS } from "../clock";
import { ncrMap } from "../map";
import { RRTS_LINE } from "../rrts";
import { FESTIVAL_IDS, FESTIVALS } from "../seasons/festivals";
import { DISHES, type Stamps } from "../social/collections";
import { zoneById } from "../world/zones";

/**
 * The Delhi Passport: a book of pixel stamps, one per achievement, in five themed pages. Every
 * stamp is worked out from what the server already knows (collection stamps, the economy
 * document, payslips, friendships, weekend plans); once earned it is written into the economy
 * document with the date and never taken away.
 */

export const PASSPORT_PAGES = ["metro", "food", "landmarks", "life", "social"] as const;
export type PassportPage = (typeof PASSPORT_PAGES)[number];

export const PAGE_TITLES: Record<PassportPage, string> = {
  metro: "Metro",
  food: "Khana",
  landmarks: "Landmarks",
  life: "Zindagi",
  social: "Dost",
};

/** Stamp art: tiles 736-751 of the tileset (scripts/generate-placeholder-art.mjs). */
export const STAMP_ART = {
  train: 736,
  lineEnd: 737,
  namoBharat: 738,
  thali: 739,
  momos: 740,
  kebab: 741,
  paratha: 742,
  chaat: 743,
  indiaGate: 744,
  minar: 745,
  lotus: 746,
  dome: 747,
  rupee: 748,
  star: 749,
  diya: 750,
  dost: 751,
} as const;

/** Everything the rules look at, gathered by the Worker. */
export type PassportFacts = {
  stamps: Stamps;
  /** Weekend plan templates turned up for (`murthal`, `lodhi-garden`...). */
  plans: ReadonlySet<string>;
  /** Friends at the top level (Bhai-log). */
  friendsMaxed: number;
  /** Payslips paid with a Job. */
  salaries: number;
  promotions: number;
  /** Haggles won at street markets. */
  haggles: number;
  /** Real ms since the Life began (one real day is one game month). */
  livedMs: number;
  /** Festivals on today, where the Player is. */
  festivalsToday: readonly string[];
  /** Street events joined (`baraat`...). */
  events: ReadonlySet<string>;
};

export type StampDef = {
  id: string;
  page: PassportPage;
  name: string;
  /** What to do, in Hinglish. */
  todo: string;
  art: number;
  need: number;
  have: (f: PassportFacts) => number;
};

const at = (f: PassportFacts, station: string) => f.stamps.places.has(`station:${station}`);

/** Main lines for "every line" and "every line's ends": not branches, not the Namo Bharat (its own stamp). */
const METRO_LINES = ncrMap.lines.filter((l) => !l.branchOf && l.id !== RRTS_LINE);
const lineEnds = METRO_LINES.flatMap((l) => [l.stations[0], l.stations[l.stations.length - 1]] as string[]);
export const LINE_ENDS: readonly string[] = [...new Set(lineEnds)];
/** Namo Bharat stations in Meerut. */
export const MEERUT_STATIONS = ["meerut-south", "shatabdi-nagar", "begumpul", "modipuram"] as const;

const METRO: StampDef[] = [
  {
    id: "metro:first-ride",
    page: "metro",
    name: "Pehli Sawari",
    todo: "Metro se kisi bhi station pe utro.",
    art: STAMP_ART.train,
    need: 1,
    have: (f) => Math.min(1, [...f.stamps.places].filter((p) => p.startsWith("station:")).length),
  },
  {
    id: "metro:every-line",
    page: "metro",
    name: "Har Line ka Musafir",
    todo: `Saari ${METRO_LINES.length} lines pe safar karo (har line ke 2 stations).`,
    art: STAMP_ART.train,
    need: METRO_LINES.length,
    have: (f) => METRO_LINES.filter((l) => l.stations.filter((s) => at(f, s)).length >= 2).length,
  },
  {
    id: "metro:line-ends",
    page: "metro",
    name: "Aakhri Station",
    todo: "Har line ke dono kinaron tak jao, Samaypur Badli se Shiv Vihar tak.",
    art: STAMP_ART.lineEnd,
    need: LINE_ENDS.length,
    have: (f) => LINE_ENDS.filter((s) => at(f, s)).length,
  },
  {
    id: "metro:meerut",
    page: "metro",
    name: "Namo Bharat se Meerut",
    todo: "Namo Bharat pakdo aur Meerut utro.",
    art: STAMP_ART.namoBharat,
    need: 1,
    have: (f) => Math.min(1, MEERUT_STATIONS.filter((s) => at(f, s)).length),
  },
];

const DISH_ART: Record<string, number> = {
  parathe: STAMP_ART.paratha,
  "chole-bhature": STAMP_ART.paratha,
  "chole-kulche": STAMP_ART.paratha,
  "lajpat-momos": STAMP_ART.momos,
  "tilla-momos": STAMP_ART.momos,
  kebab: STAMP_ART.kebab,
  "jama-kebab": STAMP_ART.kebab,
  nihari: STAMP_ART.kebab,
  "butter-chicken": STAMP_ART.kebab,
  kulle: STAMP_ART.chaat,
  "dahi-bhalle": STAMP_ART.chaat,
  chaat: STAMP_ART.chaat,
  "bengali-chaat": STAMP_ART.chaat,
  tikki: STAMP_ART.chaat,
};

/** The Murthal dhaba run is a weekend plan with Sameer, not a counter in the city. */
export const MURTHAL_PLAN = "murthal";

const FOOD: StampDef[] = [
  ...DISHES.map(
    (d): StampDef => ({
      id: `food:${d.id}`,
      page: "food",
      name: d.dish,
      todo: d.spot,
      art: DISH_ART[d.id] ?? STAMP_ART.thali,
      need: 1,
      have: (f) => (f.stamps.dishes.has(d.id) ? 1 : 0),
    }),
  ),
  {
    id: "food:murthal",
    page: "food",
    name: "Murthal ke Parathe",
    todo: "Sameer ke saath raat ko Murthal dhaba, safed makkhan wale parathe.",
    art: STAMP_ART.paratha,
    need: 1,
    have: (f) => (f.plans.has(MURTHAL_PLAN) ? 1 : 0),
  },
];

const LANDMARK_ART: Record<string, number> = {
  "india-gate": STAMP_ART.indiaGate,
  "red-fort": STAMP_ART.dome,
  "qutub-minar": STAMP_ART.minar,
  "lotus-temple": STAMP_ART.lotus,
  akshardham: STAMP_ART.dome,
  "humayuns-tomb": STAMP_ART.dome,
  "hauz-khas-fort": STAMP_ART.minar,
};
export const PASSPORT_LANDMARKS = Object.keys(LANDMARK_ART);

const LANDMARKS: StampDef[] = PASSPORT_LANDMARKS.map((id) => ({
  id: `landmark:${id}`,
  page: "landmarks",
  name: zoneById(id)?.name ?? id,
  todo: `${zoneById(id)?.name ?? id} ke gate se andar jao.`,
  art: LANDMARK_ART[id] ?? STAMP_ART.dome,
  need: 1,
  have: (f) => (f.stamps.zones.has(id) ? 1 : 0),
}));

/** A year in Delhi: twelve game months, and one real day is one game month. */
export const ANNIVERSARY_MS = 12 * REAL_DAY_MS;

const LIFE: StampDef[] = [
  {
    id: "life:raat-ka-raja",
    page: "life",
    name: "Raat ka Raja",
    todo: "Raat ki Dilli ki nauvi chitthi poori karo. Lore seekho, kismat bhi chahiye.",
    art: STAMP_ART.star,
    need: 1,
    have: (f) => (f.events.has("raat-ka-raja") ? 1 : 0),
  },
  {
    id: "life:mall-ka-bhoot",
    page: "life",
    name: "Mall ka Bhoot",
    todo: "Raat ki Dilli ka Aakhri Show poora karo. Purane malls ki kahani, thodi kismat.",
    art: STAMP_ART.star,
    need: 1,
    have: (f) => (f.events.has("mall-ka-bhoot") ? 1 : 0),
  },
  {
    id: "life:first-salary",
    page: "life",
    name: "Pehli Salary",
    todo: "Pehli tankhwah account mein aaye. Mummy ko mithai!",
    art: STAMP_ART.rupee,
    need: 1,
    have: (f) => Math.min(1, f.salaries),
  },
  {
    id: "life:first-promotion",
    page: "life",
    name: "Pehla Promotion",
    todo: "Appraisal mein promotion pao.",
    art: STAMP_ART.star,
    need: 1,
    have: (f) => Math.min(1, f.promotions),
  },
  {
    id: "life:anniversary",
    page: "life",
    name: "Dilli mein Ek Saal",
    todo: "Dilli mein poora ek saal (12 mahine) bitao.",
    art: STAMP_ART.star,
    need: 12,
    have: (f) => Math.min(12, Math.floor(f.livedMs / REAL_DAY_MS)),
  },
  {
    id: "life:first-haggle",
    page: "life",
    name: "Pehla Mol-Bhaav",
    todo: "Bazaar mein mol-bhaav karke deal pakki karo.",
    art: STAMP_ART.rupee,
    need: 1,
    have: (f) => Math.min(1, f.haggles),
  },
  ...FESTIVAL_IDS.map(
    (id): StampDef => ({
      id: `festival:${id}`,
      page: "life",
      name: `Pehli ${FESTIVALS[id].name}`,
      todo: `${FESTIVALS[id].name} ke din Dilli mein raho.`,
      art: STAMP_ART.diya,
      need: 1,
      have: (f) => (f.festivalsToday.includes(id) ? 1 : 0),
    }),
  ),
];

export const FRIENDS_FOR_STAMP = 5;

const SOCIAL: StampDef[] = [
  {
    id: "social:bhai-log",
    page: "social",
    name: "Bhai-log Gang",
    todo: `${FRIENDS_FOR_STAMP} doston ke saath Bhai-log level tak pahuncho.`,
    art: STAMP_ART.dost,
    need: FRIENDS_FOR_STAMP,
    have: (f) => Math.min(FRIENDS_FOR_STAMP, f.friendsMaxed),
  },
  {
    id: "social:wedding",
    page: "social",
    name: "Baraati",
    todo: "Kisi shaadi ki baraat mein naacho.",
    art: STAMP_ART.dost,
    need: 1,
    have: (f) => (f.events.has("baraat") ? 1 : 0),
  },
];

export const STAMPS: readonly StampDef[] = [...METRO, ...FOOD, ...LANDMARKS, ...LIFE, ...SOCIAL];

const byId = new Map(STAMPS.map((s) => [s.id, s]));

export function stampById(id: string): StampDef | undefined {
  return byId.get(id);
}

/**
 * Stamps met now that are not yet in `earned`, stamped at `now`. Returns the updated book and
 * the new stamp ids, in book order; the book is returned as is when nothing is new.
 */
export function earnStamps(
  earned: Readonly<Record<string, number>>,
  facts: PassportFacts,
  now: number,
): { passport: Record<string, number>; fresh: string[] } {
  const fresh = STAMPS.filter((s) => earned[s.id] === undefined && s.have(facts) >= s.need).map((s) => s.id);
  if (fresh.length === 0) return { passport: { ...earned }, fresh };
  const passport = { ...earned };
  for (const id of fresh) passport[id] = now;
  return { passport, fresh };
}

export type StampView = {
  id: string;
  name: string;
  todo: string;
  art: number;
  have: number;
  need: number;
  /** When earned (real ms), or null. */
  earnedAt: number | null;
};

export type PageView = { id: PassportPage; title: string; stamps: StampView[]; earned: number };

/** The book: each page's stamps with progress and the date earned. */
export function passportPages(earned: Readonly<Record<string, number>>, facts: PassportFacts): PageView[] {
  return PASSPORT_PAGES.map((page) => {
    const stamps = STAMPS.filter((s) => s.page === page).map(({ have, ...s }): StampView => {
      const at = earned[s.id] ?? null;
      return {
        id: s.id,
        name: s.name,
        todo: s.todo,
        art: s.art,
        need: s.need,
        have: at !== null ? s.need : Math.min(s.need, have(facts)),
        earnedAt: at,
      };
    });
    return { id: page, title: PAGE_TITLES[page], stamps, earned: stamps.filter((s) => s.earnedAt !== null).length };
  });
}

/** The most recently earned stamps, newest first. */
export function latestStamps(earned: Readonly<Record<string, number>>, n: number): StampDef[] {
  return Object.entries(earned)
    .filter(([id]) => byId.has(id))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([id]) => byId.get(id) as StampDef);
}
