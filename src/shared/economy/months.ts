import type { MonthKey } from "../pay-day";

/** Game month helpers on "YYYY-MM" keys. Pure. */

export function parseMonth(key: MonthKey): { year: number; month: number } {
  return { year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) };
}

/** Whole months from `from` to `to` (negative if `to` is earlier). */
export function monthsApart(from: MonthKey, to: MonthKey): number {
  const a = parseMonth(from);
  const b = parseMonth(to);
  return (b.year - a.year) * 12 + (b.month - a.month);
}

/** The month `n` months after `key` (n may be negative). */
export function addMonths(key: MonthKey, n: number): MonthKey {
  const { year, month } = parseMonth(key);
  const index = year * 12 + (month - 1) + n;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Delhi summer for bills and water: April to September (coolers on, tankers out). */
export function isSummer(key: MonthKey): boolean {
  const { month } = parseMonth(key);
  return month >= 4 && month <= 9;
}

/** Peak summer, when taps run dry in the afternoons: May and June. */
export function isPeakSummer(key: MonthKey): boolean {
  const { month } = parseMonth(key);
  return month === 5 || month === 6;
}
