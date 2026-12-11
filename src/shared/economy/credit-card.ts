/**
 * The Bharosa Bank "Udhaar Platinum" credit card: a limit, a monthly statement, a 5% minimum due,
 * 3.75% a month on anything left unpaid, a late fee for missing the minimum, and EMIs for big
 * buys. Pure; the statement is generated when a game month is settled.
 */

export const CARD_INTEREST_MONTHLY = 0.0375;
export const MIN_DUE_RATE = 0.05;
export const MIN_DUE_FLOOR = 200;
export const LATE_FEE = 500;
export const EMI_RATE_YEARLY = 0.15;
export const EMI_PROCESSING_FEE = 199;

export type Emi = { id: string; label: string; monthly: number; left: number };

/** One line on the card's statement: what was bought, for how much, in which game month. */
export type CardSpend = { label: string; amount: number; month: string };

/** Statement lines kept per statement (the oldest drop off; the totals stay exact). */
export const CARD_LINES_KEPT = 30;

export type Card = {
  limit: number;
  /** The last statement's total. */
  billed: number;
  minDue: number;
  /** Paid since the last statement. */
  paid: number;
  /** Spent since the last statement. */
  unbilled: number;
  emis: Emi[];
  /** Spends since the last statement, newest last (absent on older cards). */
  spends?: CardSpend[];
  /** The spends the last statement billed. */
  lastSpends?: CardSpend[];
};

/** The limit: one and a half months of CTC, in thousands, at least ₹20,000. */
export function cardLimit(ctc: number): number {
  return Math.max(20_000, Math.round(((ctc / 12) * 1.5) / 1000) * 1000);
}

export function newCard(ctc: number): Card {
  return { limit: cardLimit(ctc), billed: 0, minDue: 0, paid: 0, unbilled: 0, emis: [] };
}

/** Principal still owed on EMIs (not yet billed). */
export function emiOutstanding(card: Card): number {
  return card.emis.reduce((n, e) => n + e.monthly * e.left, 0);
}

/** Owed in all: unpaid statement, new spends, and EMIs to come. */
export function cardOwed(card: Card): number {
  return Math.max(0, card.billed - card.paid) + card.unbilled + emiOutstanding(card);
}

export function availableLimit(card: Card): number {
  return Math.max(0, card.limit - cardOwed(card));
}

/** The standard EMI on `principal` over `months` at the yearly rate. */
export function emiMonthly(principal: number, months: number, yearly = EMI_RATE_YEARLY): number {
  const r = yearly / 12;
  return Math.round((principal * r * (1 + r) ** months) / ((1 + r) ** months - 1));
}

export function canSpend(card: Card, amount: number): boolean {
  return amount > 0 && amount <= availableLimit(card);
}

export function spend(card: Card, amount: number): Card {
  return { ...card, unbilled: card.unbilled + amount };
}

/**
 * A spend with its statement line, or null if the limit does not cover it. Shops, the multiplex
 * and Zwiggy all pay through this.
 */
export function spendOn(card: Card, line: CardSpend): Card | null {
  if (!canSpend(card, line.amount)) return null;
  return { ...spend(card, line.amount), spends: [...(card.spends ?? []), line].slice(-CARD_LINES_KEPT) };
}

/** Converts a buy to EMIs: the processing fee goes on the next bill, the instalments after. */
export function addEmi(card: Card, emi: { id: string; label: string; price: number; months: number }): Card {
  const monthly = emiMonthly(emi.price, emi.months);
  return {
    ...card,
    unbilled: card.unbilled + EMI_PROCESSING_FEE,
    emis: [...card.emis, { id: emi.id, label: emi.label, monthly, left: emi.months }],
  };
}

export function pay(card: Card, amount: number): Card {
  return { ...card, paid: card.paid + amount };
}

/** What a full payment needs today (the statement left plus new spends). */
export function payableNow(card: Card): number {
  return Math.max(0, card.billed - card.paid) + card.unbilled;
}

export type Statement = { card: Card; interest: number; lateFee: number; emi: number; total: number; minDue: number };

/**
 * Closes the month: interest on what was left of the last statement, a late fee if even the
 * minimum was not paid, new spends, and this month's EMI instalments. Overpayments carry over.
 */
export function statement(card: Card): Statement {
  const left = card.billed - card.paid;
  const interest = left > 0 ? Math.round(left * CARD_INTEREST_MONTHLY) : 0;
  const lateFee = card.billed > 0 && card.paid < card.minDue ? LATE_FEE : 0;
  const emi = card.emis.reduce((n, e) => n + (e.left > 0 ? e.monthly : 0), 0);
  const total = Math.max(0, left + interest + lateFee + card.unbilled + emi);
  const credit = Math.min(0, left + interest + lateFee + card.unbilled + emi);
  const minDue =
    total <= MIN_DUE_FLOOR ? total : Math.min(total, Math.max(MIN_DUE_FLOOR, Math.round(total * MIN_DUE_RATE)) + emi);
  const emis = card.emis.map((e) => ({ ...e, left: e.left - 1 })).filter((e) => e.left > 0);
  return {
    card: {
      ...card,
      billed: total,
      minDue,
      paid: -credit,
      unbilled: 0,
      emis,
      spends: [],
      lastSpends: card.spends ?? [],
    },
    interest,
    lateFee,
    emi,
    total,
    minDue,
  };
}
