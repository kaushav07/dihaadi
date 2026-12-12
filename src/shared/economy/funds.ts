import type { MonthKey } from "../pay-day";
import { seededRng } from "../world/random";
import { NAV_EPOCH, navOf, type Sip } from "./invest";
import { addMonths, monthsApart } from "./months";

/**
 * Mutual funds beyond the Chillar Nifty Index Fund: a large cap, a flexi cap and a debt fund,
 * each with its own seeded monthly NAV (the same for every Player), bought by SIP or lump sum.
 * Units are kept to four decimals and always rounded down, and so is what they are worth, so
 * buying and selling can never make a rupee out of rounding. Gains are not taxed here: the
 * game ignores LTCG, STCG and TDS to keep the money simple.
 */

export const FUND_IDS = ["index", "large-cap", "flexi-cap", "debt"] as const;
export type FundId = (typeof FUND_IDS)[number];

export type Fund = {
  id: FundId;
  name: string;
  /** What kind of fund, as the app's chip says it. */
  kind: string;
  /** The long-run yearly return it is built around, in percent. */
  yearly: number;
  /** The biggest monthly move either side of the drift, as a fraction. */
  swing: number;
  risk: "Low" | "Moderate" | "High" | "Very high";
  blurb: string;
};

export const FUNDS: readonly Fund[] = [
  {
    id: "index",
    name: "Chillar Nifty Index Fund",
    kind: "Index",
    yearly: 12,
    swing: 0.06,
    risk: "Very high",
    blurb: "The fifty biggest companies, nobody picking. Low cost, no drama (except in the market).",
  },
  {
    id: "large-cap",
    name: "Bharosa Bluechip Large Cap Fund",
    kind: "Large cap",
    yearly: 11,
    swing: 0.05,
    risk: "High",
    blurb: "Big, boring, solid companies. Papa approves of every holding.",
  },
  {
    id: "flexi-cap",
    name: "Jugaadu Flexi Cap Fund",
    kind: "Flexi cap",
    yearly: 13,
    swing: 0.075,
    risk: "Very high",
    blurb: "The manager goes where the growth is: big, mid or small. Bumpier, often better.",
  },
  {
    id: "debt",
    name: "Gullak Short Duration Debt Fund",
    kind: "Debt",
    yearly: 7,
    swing: 0.004,
    risk: "Low",
    blurb: "Bonds and treasury bills. Like an FD that you can leave any month.",
  },
];

export function fundById(id: string): Fund | undefined {
  return FUNDS.find((f) => f.id === id);
}

export function isFundId(id: string): id is FundId {
  return (FUND_IDS as readonly string[]).includes(id);
}

/** Smallest lump sum, as most AMCs take. */
export const LUMP_MIN = 1_000;

/** The monthly drift that compounds to `yearly` percent. */
export function monthlyDrift(yearly: number): number {
  return (1 + yearly / 100) ** (1 / 12) - 1;
}

/**
 * A seeded price series: `start` in the epoch month, then each month moves by the drift plus a
 * swing from two averaged rolls (moves cluster near the drift; big falls are rare). Prices are
 * rounded to paise and cached.
 */
export function priceSeries(seed: string, start: number, yearly: number, swing: number): (month: MonthKey) => number {
  const drift = monthlyDrift(yearly);
  const cache = new Map<MonthKey, number>();
  return (month) => {
    const n = monthsApart(NAV_EPOCH, month);
    if (n <= 0) return start;
    const hit = cache.get(month);
    if (hit !== undefined) return hit;
    let price = start;
    for (let i = 1; i <= n; i++) {
      const m = addMonths(NAV_EPOCH, i);
      const known = cache.get(m);
      if (known !== undefined) {
        price = known;
        continue;
      }
      const rng = seededRng(`${seed}:${addMonths(NAV_EPOCH, i - 1)}`);
      const u = (rng.next() + rng.next()) / 2;
      price = Math.round(price * (1 + drift + (u - 0.5) * 2 * swing) * 100) / 100;
      cache.set(m, price);
    }
    return cache.get(month) ?? start;
  };
}

const series: Partial<Record<FundId, (month: MonthKey) => number>> = {};

/** The fund's NAV during `month`. The index fund keeps its original series. */
export function fundNav(id: FundId, month: MonthKey): number {
  if (id === "index") return navOf(month);
  let s = series[id];
  if (!s) {
    const fund = fundById(id) as Fund;
    s = priceSeries(`fund:${id}`, id === "debt" ? 10 : 100, fund.yearly, fund.swing);
    series[id] = s;
  }
  return s(month);
}

/** Units for `amount` rupees at `nav`, to four decimals, rounded down. */
export function unitsFor(amount: number, nav: number): number {
  return Math.floor((amount / nav) * 10_000 + 1e-7) / 10_000;
}

/** What `units` are worth at `nav`, in whole rupees, rounded down. */
export function worth(units: number, nav: number): number {
  return Math.floor(units * nav + 1e-6);
}

export const EMPTY_HOLDING: Sip = { monthly: 0, units: 0, invested: 0, active: false };

/** Buys `amount` rupees of the fund at this month's NAV. */
export function buyFund(holding: Sip | null, id: FundId, amount: number, month: MonthKey): Sip {
  const h = holding ?? EMPTY_HOLDING;
  const units = unitsFor(amount, fundNav(id, month));
  return { ...h, units: Math.round((h.units + units) * 10_000) / 10_000, invested: h.invested + amount };
}

export function holdingValue(holding: Sip | null, id: FundId, month: MonthKey): number {
  return holding ? worth(holding.units, fundNav(id, month)) : 0;
}
