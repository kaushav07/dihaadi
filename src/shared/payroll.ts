/**
 * Payroll: how a CTC becomes In-hand, the Indian way. Pure; see docs/pay.md for every assumption.
 *
 * Money is whole rupees. Tax follows India's new regime for FY 2025-26 (section 115BAC, as
 * amended by the Finance Act 2025). Figures were checked against secondary sources only
 * (https://cleartax.in/s/income-tax-slabs); verify against https://www.incometax.gov.in before
 * relying on the surcharge and marginal-relief details.
 */

/** New-regime slabs for FY 2025-26: [upper limit of the band, rate]. */
export const TAX_SLABS: readonly (readonly [number, number])[] = [
  [400_000, 0],
  [800_000, 0.05],
  [1_200_000, 0.1],
  [1_600_000, 0.15],
  [2_000_000, 0.2],
  [2_400_000, 0.25],
  [Number.POSITIVE_INFINITY, 0.3],
];
export const STANDARD_DEDUCTION = 75_000;
/** Section 87A: no tax up to this total income (rebate up to ₹60,000), with marginal relief above. */
export const REBATE_LIMIT = 1_200_000;
export const REBATE_MAX = 60_000;
/** Surcharge thresholds and rates; the new regime caps surcharge at 25%. */
export const SURCHARGE: readonly (readonly [number, number])[] = [
  [5_000_000, 0.1],
  [10_000_000, 0.15],
  [20_000_000, 0.25],
];
export const CESS = 0.04;

/** Tax on slabs alone, before rebate, surcharge and cess. */
export function slabTax(income: number): number {
  let tax = 0;
  let lower = 0;
  for (const [upper, rate] of TAX_SLABS) {
    if (income <= lower) break;
    tax += (Math.min(income, upper) - lower) * rate;
    lower = upper;
  }
  return tax;
}

/** Slab tax after the 87A rebate and its marginal relief. */
function taxAfterRebate(income: number): number {
  const tax = slabTax(income);
  if (income <= REBATE_LIMIT) return Math.max(0, tax - REBATE_MAX);
  // Marginal relief: tax may not exceed the income above the rebate limit.
  return Math.min(tax, income - REBATE_LIMIT);
}

/** Tax plus surcharge, with marginal relief at each surcharge threshold. */
function taxWithSurcharge(income: number): number {
  const base = taxAfterRebate(income);
  let rate = 0;
  let threshold = 0;
  for (const [limit, r] of SURCHARGE) {
    if (income > limit) {
      rate = r;
      threshold = limit;
    }
  }
  if (rate === 0) return base;
  const withSurcharge = base * (1 + rate);
  // Marginal relief: crossing a threshold may cost no more than the income above it.
  return Math.min(withSurcharge, taxWithSurcharge(threshold) + (income - threshold));
}

/** Yearly income tax under the new regime on a taxable income (after the standard deduction). */
export function incomeTax(taxableIncome: number): number {
  const income = Math.max(0, Math.floor(taxableIncome));
  return Math.round(taxWithSurcharge(income) * (1 + CESS));
}

/** How a yearly CTC splits. Every figure is yearly, in rupees. */
export type SalaryStructure = {
  ctc: number;
  /** Paid once a year "subject to performance"; in v0.1 it never is. */
  variable: number;
  basic: number;
  hra: number;
  special: number;
  /** The Company's PF contribution: part of CTC, never in hand. */
  employerPf: number;
  /** Basic + HRA + special: what the payslip calls gross. */
  gross: number;
  employeePf: number;
  tax: number;
};

/** Basic is 40% of fixed pay; HRA is half of basic (the metro rate); PF is 12% of basic each side. */
export const BASIC_SHARE = 0.4;
export const HRA_SHARE = 0.5;
export const PF_RATE = 0.12;

/** Splits a CTC. Interns get a stipend: no variable pay and no PF. */
export function salaryStructure(ctc: number, variablePayPercent: number, intern = false): SalaryStructure {
  const variable = intern ? 0 : Math.round((ctc * variablePayPercent) / 100);
  const fixed = ctc - variable;
  const basic = Math.round(fixed * BASIC_SHARE);
  const employerPf = intern ? 0 : Math.round(basic * PF_RATE);
  const gross = fixed - employerPf;
  const hra = Math.round(basic * HRA_SHARE);
  const special = gross - basic - hra;
  const employeePf = employerPf;
  // Employer PF under ₹7.5 lakh a year is not taxed, so it is left out; HRA is fully taxable in the new regime.
  const tax = incomeTax(gross - STANDARD_DEDUCTION);
  return { ctc, variable, basic, hra, special, employerPf, gross, employeePf, tax };
}

/** One game month's payslip. All figures are for that month, in rupees. */
export type Payslip = {
  ctc: number;
  daysInMonth: number;
  /** Days of the month the Job existed (less than the month in the joining month). */
  employedDays: number;
  unpaidDays: number;
  /** Monthly gross for a whole month. */
  gross: number;
  /** Gross for the days employed. */
  earned: number;
  unpaidDeduction: number;
  pf: number;
  tax: number;
  /** The month's share of variable pay, withheld. */
  variableWithheld: number;
  inHand: number;
};

/**
 * A month's payslip. Unpaid days cost `gross / daysInMonth` each. PF follows the basic actually
 * paid; tax is the projected yearly tax spread evenly over the months employed (TDS is not
 * recomputed for unpaid days). In-hand never goes below zero.
 */
export function monthlyPayslip(
  s: SalaryStructure,
  month: { daysInMonth: number; employedDays: number; unpaidDays: number },
): Payslip {
  const { daysInMonth, employedDays } = month;
  const unpaidDays = Math.min(month.unpaidDays, employedDays);
  const gross = Math.round(s.gross / 12);
  const share = employedDays / daysInMonth;
  const earned = Math.round(gross * share);
  const unpaidDeduction = Math.round((gross / daysInMonth) * unpaidDays);
  const paidShare = (employedDays - unpaidDays) / daysInMonth;
  const pf = Math.round((s.employeePf / 12) * paidShare);
  const tax = Math.round((s.tax / 12) * share);
  const variableWithheld = Math.round((s.variable / 12) * share);
  const inHand = Math.max(0, earned - unpaidDeduction - pf - tax);
  return {
    ctc: s.ctc,
    daysInMonth,
    employedDays,
    unpaidDays,
    gross,
    earned,
    unpaidDeduction,
    pf,
    tax,
    variableWithheld,
    inHand,
  };
}

/** Monthly rent for the single room, by city: a plain room with a shared bathroom in 2025-26. */
export const ROOM_RENT: Readonly<Record<string, number>> = {
  delhi: 9_000,
  gurugram: 12_000,
  noida: 9_000,
  "greater-noida": 7_000,
  ghaziabad: 7_000,
  meerut: 6_000,
  faridabad: 7_000,
};
export const DEFAULT_ROOM_RENT = 9_000;

export function roomRent(cityId: string): number {
  return ROOM_RENT[cityId] ?? DEFAULT_ROOM_RENT;
}
