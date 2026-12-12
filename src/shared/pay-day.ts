import { daysInMonth } from "./clock";
import { monthlyPayslip, type Payslip, roomRent, salaryStructure } from "./payroll";

/**
 * Pay day: at the end of every game month the Job pays In-hand and the single room charges rent.
 * Nothing runs at month end; the months that ended since the last settled one are worked out in
 * order on the next Check-in. Pure; see docs/pay.md.
 */

/** Most game months one Check-in settles; any more wait for the next one, keeping writes small. */
export const MAX_MONTHS_PER_CHECK_IN = 24;

export type MonthKey = string; // "YYYY-MM"

export function monthKey(year: number, month: number): MonthKey {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function parse(key: MonthKey): { year: number; month: number } {
  return { year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) };
}

export function nextMonth(key: MonthKey): MonthKey {
  const { year, month } = parse(key);
  return month === 12 ? monthKey(year + 1, 1) : monthKey(year, month + 1);
}

/** Game months from `first` up to but not including `until`, at most `limit` of them. */
export function monthsBetween(first: MonthKey, until: MonthKey, limit = MAX_MONTHS_PER_CHECK_IN): MonthKey[] {
  const out: MonthKey[] = [];
  for (let m = first; m < until && out.length < limit; m = nextMonth(m)) out.push(m);
  return out;
}

/** Days of a month on or after a game date ("YYYY-MM-DD"): all of them after its month, none before. */
function daysFrom(month: MonthKey, startDate: string): number {
  const { year, month: m } = parse(month);
  const dim = daysInMonth(year, m);
  const startMonth = startDate.slice(0, 7);
  if (startMonth < month) return dim;
  if (startMonth > month) return 0;
  return dim - Number(startDate.slice(8, 10)) + 1;
}

export type PayDayJob = {
  companyId: string;
  title: string;
  ctc: number;
  level: string;
  variablePayPercent: number;
  /** Game date the Job started, "YYYY-MM-DD". */
  startedGameDate: string;
};

export type SettledMonth = {
  month: MonthKey;
  companyId: string | null;
  title: string | null;
  payslip: Payslip | null;
  inHand: number;
  rent: number;
  balanceAfter: number;
};

/**
 * Settles game months in order: credits In-hand for a Job held that month (pro-rated in the
 * joining month, less unpaid days) and debits rent (pro-rated in the month the Life started).
 * The bank balance may go below zero.
 */
export function settleMonths(input: {
  months: readonly MonthKey[];
  balance: number;
  cityId: string;
  /** Game date the Life started, "YYYY-MM-DD". */
  lifeStartedGameDate: string;
  job: PayDayJob | null;
  /** Unpaid workdays per game month. */
  unpaidDays: ReadonlyMap<MonthKey, number>;
  /** The month a rented home's agreement started: from then the landlord, not the single room, charges rent. */
  leaseFrom?: MonthKey | null;
}): SettledMonth[] {
  const { job } = input;
  const structure = job ? salaryStructure(job.ctc, job.variablePayPercent, job.level === "intern") : null;
  const rent = roomRent(input.cityId);
  let balance = input.balance;
  return input.months.map((month) => {
    const { year, month: m } = parse(month);
    const dim = daysInMonth(year, m);
    const lived = daysFrom(month, input.lifeStartedGameDate);
    const leased = input.leaseFrom != null && month >= input.leaseFrom;
    const rentDue = leased ? 0 : Math.round((rent * lived) / dim);
    const employedDays = job ? daysFrom(month, job.startedGameDate) : 0;
    const payslip =
      job && structure && employedDays > 0
        ? monthlyPayslip(structure, { daysInMonth: dim, employedDays, unpaidDays: input.unpaidDays.get(month) ?? 0 })
        : null;
    const inHand = payslip?.inHand ?? 0;
    balance += inHand - rentDue;
    return {
      month,
      companyId: payslip && job ? job.companyId : null,
      title: payslip && job ? job.title : null,
      payslip,
      inHand,
      rent: rentDue,
      balanceAfter: balance,
    };
  });
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Mar 2027" for "2027-03". */
export function monthLabel(key: MonthKey): string {
  const { year, month } = parse(key);
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

/** One line in the UPI history: money in (positive) or out, and what it says. */
export type PayDayMove = { amount: number; note: string };

/**
 * Pay day as the UPI history shows it: per settled month, the salary credited and the rent
 * debited as separate rows (never one net line), skipping zeros.
 */
export function payDayMoves(settled: readonly SettledMonth[]): PayDayMove[] {
  return settled.flatMap((s) => {
    const moves: PayDayMove[] = [];
    const label = monthLabel(s.month);
    if (s.inHand > 0)
      moves.push({ amount: s.inHand, note: `Salary credited: ${label}${s.title ? ` (${s.title})` : ""}` });
    if (s.rent > 0) moves.push({ amount: -s.rent, note: `Room rent: ${label}` });
    return moves;
  });
}

/** What the old Job owes when a notice period ends partway through a month. */
export type FinalSettlement = { month: MonthKey; days: number; inHand: number; payslip: Payslip };

/**
 * The final settlement when the notice period ends: pay day pays only the Job held at month end,
 * so the old Job pays In-hand, pro rata, for the days of the last month worked before
 * `lastDayGameDate` (the day the notice ends and any new Job starts; "YYYY-MM-DD"), counted from
 * the joining date if it was the same month. Null if no day of that month was worked.
 */
export function finalSettlement(job: PayDayJob, lastDayGameDate: string): FinalSettlement | null {
  const month = lastDayGameDate.slice(0, 7);
  const { year, month: m } = parse(month);
  const dim = daysInMonth(year, m);
  const endDay = Number(lastDayGameDate.slice(8, 10));
  // Days worked: those on or after the joining date, before the day the notice ended.
  const days = Math.max(0, Math.min(endDay - 1, daysFrom(month, job.startedGameDate) - (dim - endDay + 1)));
  if (days <= 0) return null;
  const structure = salaryStructure(job.ctc, job.variablePayPercent, job.level === "intern");
  const payslip = monthlyPayslip(structure, { daysInMonth: dim, employedDays: days, unpaidDays: 0 });
  return payslip.inHand > 0 ? { month, days, inHand: payslip.inHand, payslip } : null;
}
