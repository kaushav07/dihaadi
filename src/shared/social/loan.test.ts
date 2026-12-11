import { describe, expect, it } from "vitest";
import { LOAN_EXCUSES, loanExcuse, loanOffered, reminderOutcome } from "./loan";

describe("the ₹500 loan", () => {
  it("is asked for once Bunty is a Dost, and only once", () => {
    expect(loanOffered(1, null)).toBe(false);
    expect(loanOffered(2, null)).toBe(true);
    expect(loanOffered(4, { status: "declined", reminders: 0, lentAt: 0 })).toBe(false);
  });

  it("comes back after three reminders and three days, or on its own after twelve days", () => {
    const lent = { status: "lent" as const, reminders: 0, lentAt: 0 };
    expect(reminderOutcome(lent, 5)).toBe("excuse");
    expect(reminderOutcome({ ...lent, reminders: 2 }, 1)).toBe("excuse");
    expect(reminderOutcome({ ...lent, reminders: 2 }, 3)).toBe("returns");
    expect(reminderOutcome(lent, 12)).toBe("returns");
    expect(reminderOutcome({ ...lent, status: "returned" }, 20)).toBe("nothing");
  });

  it("has an excuse for every reminder", () => {
    expect(loanExcuse(0)).toBe(LOAN_EXCUSES[0]);
    expect(loanExcuse(99)).toBe(LOAN_EXCUSES.at(-1));
  });
});
