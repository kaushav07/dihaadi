import type { MonthKey } from "../pay-day";
import { monthsApart } from "./months";

/**
 * Housing: a PG with food, a 1RK, or a room in a shared 2BHK or 3BHK, on an 11-month agreement.
 * Flats cost a broker fee (one month's rent) and a two-month security deposit; PGs take one
 * month's deposit and no broker. Rent goes up about 10% at each renewal. Pure; numbers in
 * .claude/notes/world-research/life-economy.md.
 */

export type HousingKind = "pg" | "1rk" | "2bhk-share" | "3bhk-share";

/** Whether a kind of home is a room in a shared flat (with flatmates). */
export function isSharedFlat(kind: HousingKind): boolean {
  return kind === "2bhk-share" || kind === "3bhk-share";
}

/** How many people share the flat's bills: you and one flatmate in a 2BHK, two in a 3BHK. */
export function sharersOf(kind: HousingKind): number {
  return kind === "3bhk-share" ? 3 : kind === "2bhk-share" ? 2 : 1;
}

export type HousingOption = {
  id: string;
  kind: HousingKind;
  cityId: string;
  areaId: string;
  name: string;
  /** Monthly rent in rupees (your share, for a shared flat). */
  rent: number;
  /** PGs include food (two meals) and bills. */
  foodIncluded: boolean;
  billsIncluded: boolean;
  blurb: string;
};

export const HOUSING_OPTIONS: readonly HousingOption[] = [
  {
    id: "pg-laxmi-nagar",
    kind: "pg",
    cityId: "delhi",
    areaId: "laxmi-nagar",
    name: "Sharma Boys & Girls PG (double sharing)",
    rent: 8_500,
    foodIncluded: true,
    billsIncluded: true,
    blurb: "Two meals, WiFi 'fast hai', gate closes 11 pm. Roommate snores in three languages.",
  },
  {
    id: "pg-mukherjee-nagar",
    kind: "pg",
    cityId: "delhi",
    areaId: "mukherjee-nagar",
    name: "Aspirant Abode PG (double sharing)",
    rent: 9_500,
    foodIncluded: true,
    billsIncluded: true,
    blurb: "Rajma on Sundays, silence after 10 pm. Everyone else is preparing for UPSC.",
  },
  {
    id: "1rk-munirka",
    kind: "1rk",
    cityId: "delhi",
    areaId: "munirka",
    name: "1RK in Munirka (third floor, no lift)",
    rent: 10_000,
    foodIncluded: false,
    billsIncluded: false,
    blurb: "Room + kitchen slab. Landlord lives downstairs and notices everything.",
  },
  {
    id: "1rk-noida-15",
    kind: "1rk",
    cityId: "noida",
    areaId: "noida-sector-15",
    name: "1RK in Noida Sector 15",
    rent: 11_000,
    foodIncluded: false,
    billsIncluded: false,
    blurb: "Near the metro. Builder floor, wall-mounted geyser, strong opinions about parking.",
  },
  {
    id: "1rk-indirapuram",
    kind: "1rk",
    cityId: "ghaziabad",
    areaId: "ghaziabad-indirapuram",
    name: "1RK in Indirapuram",
    rent: 8_500,
    foodIncluded: false,
    billsIncluded: false,
    blurb: "Cheaper and roomier. The light goes sometimes; the neighbours have inverters.",
  },
  {
    id: "1rk-greater-noida-west",
    kind: "1rk",
    cityId: "greater-noida",
    areaId: "greater-noida-west",
    name: "1RK in Greater Noida West",
    rent: 7_500,
    foodIncluded: false,
    billsIncluded: false,
    blurb: "New tower, half-built neighbours, long power cuts in summer.",
  },
  {
    id: "2bhk-noida-62",
    kind: "2bhk-share",
    cityId: "noida",
    areaId: "noida-sector-62",
    name: "Shared 2BHK, Noida Sector 62",
    rent: 11_000,
    foodIncluded: false,
    billsIncluded: false,
    blurb: "Your own room, a flatmate who 'will clean tomorrow', a balcony full of his cycle.",
  },
  {
    id: "2bhk-sushant-lok",
    kind: "2bhk-share",
    cityId: "gurugram",
    areaId: "gurugram-sushant-lok",
    name: "Shared 2BHK, Sushant Lok (near Sector 45)",
    rent: 15_000,
    foodIncluded: false,
    billsIncluded: false,
    blurb: "Society with a gym nobody uses. Maid, cook and flatmate drama included.",
  },
  {
    id: "3bhk-laxmi-nagar",
    kind: "3bhk-share",
    cityId: "delhi",
    areaId: "laxmi-nagar",
    name: "Shared 3BHK, Laxmi Nagar (Vikas Marg side)",
    rent: 7_500,
    foodIncluded: false,
    billsIncluded: false,
    blurb: "Three rooms, one bathroom queue at 9 am. Metro is 5 minutes, the fridge is a battlefield.",
  },
  {
    id: "3bhk-noida-50",
    kind: "3bhk-share",
    cityId: "noida",
    areaId: "noida-sector-50",
    name: "Shared 3BHK, Noida Sector 50",
    rent: 9_000,
    foodIncluded: false,
    billsIncluded: false,
    blurb: "Society flat, park downstairs, two flatmates and a chore chart nobody follows.",
  },
  {
    id: "3bhk-dlf-phase-3",
    kind: "3bhk-share",
    cityId: "gurugram",
    areaId: "gurugram-dlf-phase-3",
    name: "Shared 3BHK, DLF Phase 3",
    rent: 12_000,
    foodIncluded: false,
    billsIncluded: false,
    blurb: "Walk to Cyber City. Flatmates work three different shifts; the geyser works one.",
  },
];

export function housingOption(id: string): HousingOption | undefined {
  return HOUSING_OPTIONS.find((h) => h.id === id);
}

/** Months in a rent agreement: 11, so nobody has to register it. */
export const AGREEMENT_MONTHS = 11;
/** The landlord's raise at renewal. */
export const RENEWAL_HIKE = 0.1;
/** Missed rents before eviction. */
export const EVICT_AFTER_MISSED = 3;

export function brokerFee(option: HousingOption): number {
  return option.kind === "pg" ? 0 : option.rent;
}

export function securityDeposit(option: HousingOption): number {
  return option.kind === "pg" ? option.rent : option.rent * 2;
}

/** What moving in costs today: broker, deposit and the first month's rent. */
export function moveInCost(option: HousingOption): { broker: number; deposit: number; rent: number; total: number } {
  const broker = brokerFee(option);
  const deposit = securityDeposit(option);
  return { broker, deposit, rent: option.rent, total: broker + deposit + option.rent };
}

/** A renewed rent: +10%, rounded to the nearest ₹100 like a landlord would. */
export function renewedRent(rent: number): number {
  return Math.round((rent * (1 + RENEWAL_HIKE)) / 100) * 100;
}

/** The Player's current agreement. */
export type Lease = {
  optionId: string;
  kind: HousingKind;
  cityId: string;
  areaId: string;
  rent: number;
  deposit: number;
  /** Month moved in (its rent was paid upfront). */
  startMonth: MonthKey;
  /** Unpaid rent so far. */
  arrears: number;
  /** Rents missed in a row. */
  missed: number;
};

export function newLease(option: HousingOption, month: MonthKey): Lease {
  return {
    optionId: option.id,
    kind: option.kind,
    cityId: option.cityId,
    areaId: option.areaId,
    rent: option.rent,
    deposit: securityDeposit(option),
    startMonth: month,
    arrears: 0,
    missed: 0,
  };
}

/** Whether the agreement renews (with a hike) at the start of `month`. */
export function renewsIn(lease: Lease, month: MonthKey): boolean {
  const n = monthsApart(lease.startMonth, month);
  return n > 0 && n % AGREEMENT_MONTHS === 0;
}

export type RentStatus = "ok" | "warning" | "final-notice" | "evicted";

export function rentStatus(missed: number): RentStatus {
  if (missed <= 0) return "ok";
  if (missed === 1) return "warning";
  if (missed < EVICT_AFTER_MISSED) return "final-notice";
  return "evicted";
}

/**
 * What comes back from the deposit at move-out: painting for a flat lived in six months or more,
 * a cleaning charge for flats, and any rent still owed. Never below zero (the landlord keeps it all).
 */
export function moveOutRefund(
  lease: Lease,
  month: MonthKey,
): { deposit: number; painting: number; cleaning: number; arrears: number; refund: number } {
  const flat = lease.kind !== "pg";
  const lived = monthsApart(lease.startMonth, month);
  const painting = flat && lived >= 6 ? 2_500 : 0;
  const cleaning = flat ? 1_000 : 0;
  const refund = Math.max(0, lease.deposit - painting - cleaning - lease.arrears);
  return { deposit: lease.deposit, painting, cleaning, arrears: lease.arrears, refund };
}

/**
 * One month of rent: renewal first (with its hike), then rent plus arrears if the balance
 * covers them, else the month's rent joins the arrears. Three misses in a row and it's over.
 */
export function chargeRent(
  lease: Lease,
  month: MonthKey,
  balance: number,
): { lease: Lease; paid: number; renewed: boolean; status: RentStatus } {
  const renewed = renewsIn(lease, month);
  const rent = renewed ? renewedRent(lease.rent) : lease.rent;
  const due = rent + lease.arrears;
  if (balance >= due) {
    return { lease: { ...lease, rent, arrears: 0, missed: 0 }, paid: due, renewed, status: "ok" };
  }
  const missed = lease.missed + 1;
  return {
    lease: { ...lease, rent, arrears: lease.arrears + rent, missed },
    paid: 0,
    renewed,
    status: rentStatus(missed),
  };
}
