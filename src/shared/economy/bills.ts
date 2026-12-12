import type { MonthKey } from "../pay-day";
import { type HousingKind, sharersOf } from "./housing";
import { isSummer } from "./months";

/**
 * Bijli and paani bills for a month. Pure; tariffs are 2025-26 domestic slabs (see
 * .claude/notes/world-research/life-economy.md). PGs include both.
 */

/** [units in this slab, rupees per unit]; the last slab is open-ended. */
type Slabs = readonly (readonly [number, number])[];

type Tariff = { slabs: Slabs; fixed: number; subsidy?: "delhi" };

const DELHI: Tariff = {
  slabs: [
    [200, 3],
    [200, 4.5],
    [400, 6.5],
    [400, 7],
    [Number.POSITIVE_INFINITY, 8],
  ],
  fixed: 0,
  subsidy: "delhi",
};
const UP: Tariff = {
  slabs: [
    [100, 5.5],
    [50, 6],
    [150, 6.5],
    [Number.POSITIVE_INFINITY, 7],
  ],
  fixed: 150,
};
const HARYANA: Tariff = {
  slabs: [
    [50, 2.2],
    [50, 2.7],
    [50, 2.95],
    [150, 5.25],
    [Number.POSITIVE_INFINITY, 6.3],
  ],
  fixed: 0,
};

export const TARIFFS: Readonly<Record<string, Tariff>> = {
  delhi: DELHI,
  noida: UP,
  "greater-noida": UP,
  ghaziabad: UP,
  meerut: UP,
  gurugram: HARYANA,
  faridabad: HARYANA,
};

function slabCharge(units: number, slabs: Slabs): number {
  let left = units;
  let total = 0;
  for (const [size, rate] of slabs) {
    const used = Math.min(left, size);
    total += used * rate;
    left -= used;
    if (left <= 0) break;
  }
  return total;
}

/** Units a home uses in a month; a shared flat's are the whole flat's (split later). */
export function monthlyUnits(kind: HousingKind, month: MonthKey, appliances: { inverter: boolean }): number {
  if (kind === "pg") return 0;
  const summer = isSummer(month);
  const base = kind === "1rk" ? 90 : kind === "2bhk-share" ? 240 : 330;
  const cooling = summer ? (kind === "1rk" ? 110 : kind === "2bhk-share" ? 320 : 450) : 0;
  return base + cooling + (appliances.inverter ? 15 : 0);
}

export type ElectricityBill = {
  units: number;
  /** Before any subsidy. */
  gross: number;
  subsidy: number;
  /** What the whole connection pays. */
  net: number;
  /** Your share of it. */
  share: number;
  /** "200 units free" applied this month. */
  freeScheme: boolean;
};

/**
 * The month's electricity bill. Delhi: nothing to pay up to 200 units, half off (up to ₹800)
 * from 201 to 400, none above. A shared flat splits the bill between the flatmates.
 */
export function electricityBill(cityId: string, units: number, sharers = 1): ElectricityBill {
  const tariff = TARIFFS[cityId] ?? UP;
  const gross = Math.round(slabCharge(units, tariff.slabs) + (units > 0 ? tariff.fixed : 0));
  let subsidy = 0;
  if (tariff.subsidy === "delhi") {
    if (units <= 200) subsidy = gross;
    else if (units <= 400) subsidy = Math.min(800, Math.round(gross / 2));
  }
  const net = gross - subsidy;
  return {
    units,
    gross,
    subsidy,
    net,
    share: Math.round(net / sharers),
    freeScheme: tariff.subsidy === "delhi" && units > 0 && units <= 200,
  };
}

/** A 20 L can of drinking water from the local supplier. */
export const WATER_CAN_PRICE = 40;
/** Cans a month for one person without an RO. */
export const CANS_PER_MONTH = 15;

/** Drinking water for the month: cans unless there is an RO at home; PGs have a water cooler. */
export function drinkingWaterCost(kind: HousingKind, hasRo: boolean): number {
  if (kind === "pg" || hasRo) return 0;
  return WATER_CAN_PRICE * CANS_PER_MONTH;
}

/**
 * Months the taps run short across Delhi NCR: April to July, from the first heat until the
 * monsoon refills the Yamuna and the borewells. A private tanker is worth booking then.
 */
export const WATER_SHORT_MONTHS: readonly number[] = [4, 5, 6, 7];

/** Whether water is short in this game month (1-12, or a "YYYY-MM" key). */
export function isWaterShort(month: number | MonthKey): boolean {
  const m = typeof month === "number" ? month : Number(month.slice(5, 7));
  return WATER_SHORT_MONTHS.includes(m);
}

/** A private tanker while water is short: the 1RK pays it all (₹1,200), flatmates split ₹1,600 or ₹1,800. */
export function tankerCost(kind: HousingKind): number {
  return kind === "2bhk-share" ? 800 : kind === "3bhk-share" ? 600 : 1_200;
}

export type MonthBills = { electricity: ElectricityBill | null; water: number };

export function monthBills(
  home: { kind: HousingKind; cityId: string },
  month: MonthKey,
  appliances: { inverter: boolean; ro: boolean },
): MonthBills {
  if (home.kind === "pg") return { electricity: null, water: 0 };
  const units = monthlyUnits(home.kind, month, appliances);
  return {
    electricity: electricityBill(home.cityId, units, sharersOf(home.kind)),
    water: drinkingWaterCost(home.kind, appliances.ro),
  };
}
