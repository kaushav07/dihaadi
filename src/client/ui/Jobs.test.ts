import { describe, expect, it } from "vitest";
import { formatMonthKey } from "./Jobs";

describe("formatMonthKey", () => {
  it("names the month instead of showing the raw key", () => {
    expect(formatMonthKey("2025-04")).toBe("Apr 2025");
    expect(formatMonthKey("2027-12")).toBe("Dec 2027");
  });

  it("leaves anything it cannot read alone", () => {
    expect(formatMonthKey("soon")).toBe("soon");
  });
});
