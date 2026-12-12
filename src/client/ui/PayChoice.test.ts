import { describe, expect, it } from "vitest";
import { canPay } from "./PayChoice";

describe("paying at a counter", () => {
  it("checks the bank balance for UPI and the card's limit for the card", () => {
    expect(canPay("upi", 100, 100, null)).toBe(true);
    expect(canPay("upi", 101, 100, 5_000)).toBe(false);
    expect(canPay("card", 101, 0, 5_000)).toBe(true);
    expect(canPay("card", 5_001, 99_000, 5_000)).toBe(false);
    expect(canPay("card", 10, 99_000, null)).toBe(false);
  });
});
