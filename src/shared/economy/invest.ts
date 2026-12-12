import type { MonthKey } from "../pay-day";
import { seededRng } from "../world/random";
import { addMonths, monthsApart } from "./months";

/**
 * Savings: fixed deposits at Bharosa Bank and a monthly SIP in the Chillar Nifty Index Fund.
 * Returns are simulated but deterministic: the fund's NAV for a month is the same for everyone.
 */

export const FD_TERMS = [6, 12, 24, 36] as const;
export type FdTerm = (typeof FD_TERMS)[number];
/**
 * Yearly rates by term in game months, in percent: a 2025-style card (big banks paid about
 * 6.5% for six months up to about 7.25% for three years before the cuts).
 */
export const FD_RATES: Readonly<Record<FdTerm, number>> = { 6: 6.5, 12: 6.8, 24: 7, 36: 7.25 };
export const FD_MIN = 5_000;
/** Breaking early pays this many percentage points less, on the time actually held. */
export const FD_BREAK_PENALTY = 1;

export type Fd = { id: string; principal: number; rate: number; term: FdTerm; startMonth: MonthKey };

/** Quarterly compounding, the way banks do it. */
function compound(principal: number, ratePct: number, months: number): number {
  const quarters = months / 3;
  return Math.round(principal * (1 + ratePct / 400) ** quarters);
}

export function fdMaturityMonth(fd: Fd): MonthKey {
  return addMonths(fd.startMonth, fd.term);
}

export function fdMaturityValue(fd: Fd): number {
  return compound(fd.principal, fd.rate, fd.term);
}

/** What the FD is worth today: interest so far, without the early-break penalty. */
export function fdValueAt(fd: Fd, month: MonthKey): number {
  const held = Math.max(0, Math.min(fd.term, monthsApart(fd.startMonth, month)));
  return compound(fd.principal, fd.rate, held);
}

/** Paid out when breaking an FD before maturity: the rate less the penalty, on months held. */
export function fdBreakValue(fd: Fd, month: MonthKey): number {
  const held = Math.max(0, Math.min(fd.term, monthsApart(fd.startMonth, month)));
  return compound(fd.principal, Math.max(0, fd.rate - FD_BREAK_PENALTY), held);
}

/** The fund's first NAV, in the first game month. */
export const NAV_START = 100;
export const NAV_EPOCH: MonthKey = "2027-01";
/** About 12% a year on average, with real ups and downs (±6% in a month). */
const MONTHLY_DRIFT = 0.0095;
const MONTHLY_SWING = 0.06;

/** This month's market move (a fraction), from a seeded roll: the same for every Player. */
export function marketMove(month: MonthKey): number {
  const rng = seededRng(`nifty:${month}`);
  // Two rolls averaged: moves cluster around the drift, crashes are rare.
  const u = (rng.next() + rng.next()) / 2;
  return MONTHLY_DRIFT + (u - 0.5) * 2 * MONTHLY_SWING;
}

const navCache = new Map<MonthKey, number>();

/** The fund's NAV during `month` (fixed for the whole month), rounded to paise. */
export function navOf(month: MonthKey): number {
  const n = monthsApart(NAV_EPOCH, month);
  if (n <= 0) return NAV_START;
  const cached = navCache.get(month);
  if (cached !== undefined) return cached;
  let nav = NAV_START;
  for (let i = 1; i <= n; i++) {
    const m = addMonths(NAV_EPOCH, i);
    const hit = navCache.get(m);
    if (hit !== undefined) {
      nav = hit;
      continue;
    }
    nav *= 1 + marketMove(addMonths(NAV_EPOCH, i - 1));
    navCache.set(m, Math.round(nav * 100) / 100);
  }
  return navCache.get(month) ?? NAV_START;
}

export type Sip = { monthly: number; units: number; invested: number; active: boolean };
export const SIP_MIN = 500;

/**
 * Buys this month's units: whole rupees in, units to four decimals rounded down (rounding up
 * would hand out a sliver of a unit nobody paid for).
 */
export function sipBuy(sip: Sip, month: MonthKey): Sip {
  const units = Math.floor((sip.monthly / navOf(month)) * 10_000 + 1e-7) / 10_000;
  return { ...sip, units: Math.round((sip.units + units) * 10_000) / 10_000, invested: sip.invested + sip.monthly };
}

/** What the units are worth this month, in whole rupees rounded down. */
export function sipValue(sip: Sip, month: MonthKey): number {
  return Math.floor(sip.units * navOf(month) + 1e-6);
}
