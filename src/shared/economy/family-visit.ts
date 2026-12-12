import { realToGame } from "../clock";
import { ordinal, type Ymd } from "../social/weddings";
import { seededRng } from "../world/random";

/**
 * Mummy-Papa come to Delhi once or twice a game year, announced in a family call three weeks
 * ahead. The Player cleans the room, picks them up at New Delhi railway station or ISBT Kashmere
 * Gate, shows them around (Akshardham, Red Fort, India Gate, Bangla Sahib) and takes them for a
 * good meal. Their happiness comes from the places, a clean home and the food; when they leave,
 * Mummy slips ghar ka khana (achaar, ladoo) into the bag and a little money "for emergencies".
 */

export type Arrival = { place: string; name: string; how: string };

export const ARRIVALS: readonly Arrival[] = [
  { place: "station:new-delhi", name: "New Delhi Railway Station", how: "Shatabdi se, coach C3" },
  { place: "station:kashmere-gate", name: "ISBT Kashmere Gate", how: "Volvo bus se, platform 42 ke paas" },
];

export type Sight = { id: string; name: string; places: readonly string[]; fee: number; line: string };

/** Fees for three (the Player and both parents), Indian-citizen rates. */
export const SIGHTS: readonly Sight[] = [
  {
    id: "akshardham",
    name: "Akshardham",
    places: ["station:akshardham"],
    fee: 0,
    line: "Papa ne phone jama karwaya aur pehli baar 2 ghante bina WhatsApp ke rahe. Mummy: 'Kitna sundar hai!'",
  },
  {
    id: "red-fort",
    name: "Lal Qila",
    places: ["station:lal-quila", "hub:chandni-chowk"],
    fee: 105,
    line: "Papa ne guide ko 15 minute history padhai. Guide ne notes liye.",
  },
  {
    id: "india-gate",
    name: "India Gate",
    places: ["station:central-secretariat", "station:khan-market"],
    fee: 0,
    line: "Kartavya Path pe shaam, ice cream, aur Mummy ki 40 photos. Har ek mein Papa ki aankh band.",
  },
  {
    id: "bangla-sahib",
    name: "Gurudwara Bangla Sahib",
    places: ["station:patel-chowk", "station:rajiv-chowk", "hub:connaught-place"],
    fee: 0,
    line: "Sarovar ke kinare shanti, phir langar. Mummy ne kada prasad do baar liya. Papa ne seva ki.",
  },
];

/** Where a good family meal is had, and what it costs for three. */
export const MEAL_PLACES: readonly string[] = [
  "hub:connaught-place",
  "station:khan-market",
  "hub:chandni-chowk",
  "hub:saket-district-centre",
  "station:rajiv-chowk",
];
export const MEAL_PRICE = 2_400;
export const CLEAN_ENERGY = -10;

export type Visit = {
  id: string;
  arrival: Arrival;
  /** First and last game day of the stay. */
  from: Ymd;
  to: Ymd;
  /** The day the family call announces it. */
  announced: Ymd;
};

export const VISIT_DAYS = 3;
export const ANNOUNCE_LEAD_DAYS = 21;
/** Game hours Mummy-Papa arrive on the first day. */
export const PICKUP_HOURS = { from: 7, to: 16 } as const;
export const SIGHT_HOURS = { from: 9, to: 20 } as const;

const fromOrdinal = (n: number): Ymd => {
  const d = new Date(n * 86_400_000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
};

/** A year's visits: one in spring or autumn, and half the years a second one. */
export function visitsInYear(playerId: string, year: number): Visit[] {
  const rng = seededRng(`visit:${playerId}:${year}`);
  const months = rng.chance(0.5) ? [rng.pick([3, 4]), rng.pick([9, 10])] : [rng.pick([3, 4, 9, 10])];
  return months.map((month, k) => {
    const from = { year, month, day: rng.int(5, 20) };
    const start = ordinal(from);
    return {
      id: `v:${year}:${k}`,
      arrival: rng.pick(ARRIVALS),
      from,
      to: fromOrdinal(start + VISIT_DAYS - 1),
      announced: fromOrdinal(start - ANNOUNCE_LEAD_DAYS),
    };
  });
}

/**
 * The visit to show on `today`: announced and not yet over (with a day's grace to say bye), and
 * only ones announced after the Life began (`since`), so a new Player is never told late.
 */
export function visitOn(playerId: string, today: Ymd, since: Ymd): Visit | null {
  const t = ordinal(today);
  const visits = [...visitsInYear(playerId, today.year - 1), ...visitsInYear(playerId, today.year)];
  return (
    visits.find((v) => ordinal(v.announced) >= ordinal(since) && t >= ordinal(v.announced) && t <= ordinal(v.to) + 1) ??
    null
  );
}

export function visitPhase(visit: Visit, today: Ymd): "announced" | "arriving" | "staying" | "leaving" {
  const t = ordinal(today);
  if (t < ordinal(visit.from)) return "announced";
  if (t === ordinal(visit.from)) return "arriving";
  if (t <= ordinal(visit.to)) return "staying";
  return "leaving";
}

export type VisitState = {
  cleaned: boolean;
  pickedUp: boolean;
  seen: string[];
  meal: boolean;
  done: boolean;
  happiness: number;
};

export const VISIT_START: VisitState = {
  cleaned: false,
  pickedUp: false,
  seen: [],
  meal: false,
  done: false,
  happiness: 0,
};

/** 0-100: picked up 20, a clean home 20, each sight 12, a good meal 15 (capped). */
export function happinessOf(v: VisitState): number {
  const n = (v.pickedUp ? 20 : 0) + (v.cleaned ? 20 : 0) + v.seen.length * 12 + (v.meal ? 15 : 0);
  return Math.min(100, n);
}

/** What Mummy leaves when they go: money by how happy they were, and ghar ka khana in the bag. */
export function farewellGifts(happiness: number): { money: number; items: string[]; mood: number; line: string } {
  const money = 1_000 + Math.round((happiness * 30) / 500) * 500;
  const items = ["ghar-ka-achaar", "mummy-ke-ladoo", "mummy-ke-ladoo"];
  const line =
    happiness >= 80
      ? "Mummy: 'Itna achha laga beta. Bag mein achaar aur ladoo rakhe hain. Aur ye paise, mana mat karna.' Papa ne kandhe pe haath rakha."
      : happiness >= 45
        ? "Mummy: 'Achha laga. Kamra thoda aur saaf rakha karo. Ladoo rakhe hain, roz ek khana.'"
        : "Mummy: 'Busy rehte ho, samajhte hain. Bas khaana time pe khana.' Bag mein achaar chupa diya.";
  return { money, items, mood: 6 + Math.round(happiness / 8), line };
}

/** The family call line that announces a visit. */
export function announceLine(visit: Visit): string {
  const d = visit.from;
  return `Beta, hum ${d.day}/${d.month} ko Dilli aa rahe hain! ${visit.arrival.how}, ${visit.arrival.name}. Kamra saaf rakhna, haan!`;
}

const ymdAt = (ms: number): Ymd => {
  const t = realToGame(ms);
  return { year: t.year, month: t.month, day: t.day };
};

/** The line Mummy-Papa's calls carry while a visit is still ahead, or null. */
export function visitNewsLine(playerId: string, now: number, lifeStarted: number): string | null {
  const today = ymdAt(now);
  const visit = visitOn(playerId, today, ymdAt(lifeStarted));
  return visit && visitPhase(visit, today) === "announced" ? announceLine(visit) : null;
}
