import type { MonthKey } from "../pay-day";
import { festivalCalendar } from "../seasons/festivals";
import type { GameDay } from "../seasons/weather";
import { priceSeries, unitsFor, worth } from "./funds";

/**
 * Gold: digital gold bought by the rupee, or 24K coins from the Sona Sansaar jeweller. The price
 * per gram is a seeded monthly series (about 10% a year, gentler swings than shares). Buying
 * pays 3% GST; selling gets the buy-back rate. On Dhanteras and Akshaya Tritiya the jeweller
 * waives the making charge on coins, and buying anything gold feels like shagun.
 */

export type GoldHolding = {
  /** Digital gold, grams to four decimals. */
  digital: number;
  /** Coins, whole grams. */
  coins: number;
  /** Rupees put in (including GST and making charges), for the gain shown. */
  invested: number;
};

export const EMPTY_GOLD: GoldHolding = { digital: 0, coins: 0, invested: 0 };

/** 24K, per gram, in the first game month: about where it stood in late 2025. */
export const GOLD_START = 12_000;
export const GOLD_GST = 0.03;
/** The making charge on coins on an ordinary day. */
export const COIN_MAKING = 0.06;
/** Buy-back pays this much less than the day's price. */
export const BUYBACK_SPREAD = 0.02;
export const COIN_GRAMS = [1, 2, 5, 10] as const;
export type CoinGrams = (typeof COIN_GRAMS)[number];
export const DIGITAL_MIN = 100;
/** Mood lift for buying gold on an auspicious day. */
export const SHAGUN_MOOD = 4;

const series = priceSeries("gold", GOLD_START, 10, 0.035);

/** Price per gram during `month`, in rupees and paise. */
export function goldPrice(month: MonthKey): number {
  return series(month);
}

/** Grams of digital gold for `amount` rupees: the GST comes out first; rounded down. */
export function digitalGrams(amount: number, month: MonthKey): number {
  return unitsFor(amount, goldPrice(month) * (1 + GOLD_GST));
}

/** What the jeweller or app pays back for `grams`: the price less the spread, rounded down. */
export function buybackValue(grams: number, month: MonthKey): number {
  return worth(grams, goldPrice(month) * (1 - BUYBACK_SPREAD));
}

/** What the holding would fetch this month. */
export function goldValue(gold: GoldHolding | null, month: MonthKey): number {
  return gold ? buybackValue(gold.digital, month) + buybackValue(gold.coins, month) : 0;
}

/** A coin's price: gold, the making charge (none on a festival), then GST; rounded up to the rupee. */
export function coinPrice(grams: CoinGrams, month: MonthKey, festival: boolean): number {
  const making = festival ? 0 : COIN_MAKING;
  return Math.ceil(grams * goldPrice(month) * (1 + making) * (1 + GOLD_GST) - 1e-6);
}

export type GoldDay = "dhanteras" | "akshaya-tritiya";

export const GOLD_DAY_NAMES: Record<GoldDay, string> = {
  dhanteras: "Dhanteras",
  "akshaya-tritiya": "Akshaya Tritiya",
};

function dayNumber(d: GameDay): number {
  return Math.round(Date.UTC(d.year, d.month - 1, d.day) / 86_400_000);
}

function shift(d: GameDay, days: number): GameDay {
  const t = new Date(Date.UTC(d.year, d.month - 1, d.day + days));
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

/**
 * The year's two gold days. Dhanteras opens the Diwali run on the festivals calendar. Akshaya
 * Tritiya (Vaishakh Shukla Tritiya) falls 46 days after Holi in the years researched there
 * (2026: 4 March and 19 April), so it is worked out from Holi.
 */
export function goldDays(year: number): Record<GoldDay, GameDay> {
  const spans = festivalCalendar(year);
  const diwali = spans.find((s) => s.id === "diwali");
  const holi = spans.find((s) => s.id === "holi");
  if (!diwali || !holi) throw new Error(`festival calendar for ${year} is missing Diwali or Holi`);
  // The Holi span starts the evening before (Holika Dahan).
  return { dhanteras: diwali.start, "akshaya-tritiya": shift(holi.start, 47) };
}

/** The gold day falling on `d`, if any. */
export function goldDayOn(d: GameDay): GoldDay | null {
  const days = goldDays(d.year);
  const today = dayNumber(d);
  for (const id of ["dhanteras", "akshaya-tritiya"] as const) if (dayNumber(days[id]) === today) return id;
  return null;
}

/** The next gold day on or after `d`, and how many days away it is. */
export function nextGoldDay(d: GameDay): { id: GoldDay; on: GameDay; inDays: number } {
  const today = dayNumber(d);
  const all = [d.year, d.year + 1].flatMap((y) =>
    (Object.entries(goldDays(y)) as [GoldDay, GameDay][]).map(([id, on]) => ({ id, on })),
  );
  const next = all
    .map((g) => ({ ...g, inDays: dayNumber(g.on) - today }))
    .filter((g) => g.inDays >= 0)
    .sort((a, b) => a.inDays - b.inDays)[0];
  if (!next) throw new Error("no gold day in two years");
  return next;
}
