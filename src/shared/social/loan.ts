/**
 * The ₹500 loan: once Bunty is a Dost (level 2), he asks to borrow ₹500 "till Monday". Getting it
 * back takes reminders and patience: he returns it after three reminders once three game days
 * have passed, or on his own after twelve, with a box of soan papdi as interest.
 */
export const LOAN_AMOUNT = 500;
export const LOAN_FRIEND = "bunty" as const;
/** Bunty asks once he is at this level. */
export const LOAN_ASK_LEVEL = 2;
export const LOAN_MIN_DAYS = 3;
export const LOAN_REMINDERS = 3;
export const LOAN_GIVE_UP_DAYS = 12;

export type LoanStatus = "lent" | "returned" | "declined";
export type Loan = { status: LoanStatus; reminders: number; lentAt: number };

export const LOAN_ASK =
  "Bhai ek kaam tha. ₹500 de sakta hai? Monday ko pakka lauta dunga. Mummy kasam. (Mummy ko mat batana.)";

/** What Bunty says on each reminder, in order; the last one repeats. */
export const LOAN_EXCUSES = [
  "Haan haan, salary aate hi. Tu tension mat le. Main hoon na.",
  "UPI server down hai bhai. NPCI ko bol, mujhe nahi.",
  "Bhej diya tha! Tere phone mein aaya nahi? Network check kar. (Jeeyo hai na tera.)",
  "Tu ₹500 ke liye itna? Dosti ka koi mol nahi kya? ...Achha kal pakka.",
] as const;

export const LOAN_RETURN = "Le bhai, ₹500. Poore. Aur ye soan papdi ka dabba, byaaj samajh le. Ab toh hug de.";

export const LOAN_DECLINED = "Koi na bhai. Main Sameer se le lunga. (Sameer ne bhi mana kar diya.)";

export function loanExcuse(reminders: number): string {
  return LOAN_EXCUSES[Math.min(reminders, LOAN_EXCUSES.length - 1)] as string;
}

/** Whether Bunty asks now: he is at least a Dost and there has never been a loan. */
export function loanOffered(level: number, loan: Loan | null): boolean {
  return loan === null && level >= LOAN_ASK_LEVEL;
}

/**
 * What a reminder does after `gameDays` days: Bunty pays up (after enough reminders and days, or
 * once it has been far too long), or makes the next excuse.
 */
export function reminderOutcome(loan: Loan, gameDays: number): "returns" | "excuse" | "nothing" {
  if (loan.status !== "lent") return "nothing";
  const reminded = loan.reminders + 1;
  if (gameDays >= LOAN_GIVE_UP_DAYS) return "returns";
  return reminded >= LOAN_REMINDERS && gameDays >= LOAN_MIN_DAYS ? "returns" : "excuse";
}
