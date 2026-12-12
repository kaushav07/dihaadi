import { describe, expect, it } from "vitest";
import { formatGameDateKey, formatMonthKey, needsLine } from "./Jobs";

describe("formatMonthKey", () => {
  it("names the month instead of showing the raw key", () => {
    expect(formatMonthKey("2025-04")).toBe("Apr 2025");
    expect(formatMonthKey("2027-12")).toBe("Dec 2027");
  });

  it("leaves anything it cannot read alone", () => {
    expect(formatMonthKey("soon")).toBe("soon");
  });
});

describe("formatGameDateKey", () => {
  it("names the day the way the HUD does", () => {
    expect(formatGameDateKey("2025-04-30")).toBe("30 Apr 2025");
    expect(formatGameDateKey("2027-01-05")).toBe("5 Jan 2027");
  });

  it("leaves anything it cannot read alone", () => {
    expect(formatGameDateKey("2025-04")).toBe("2025-04");
  });
});

describe("needsLine", () => {
  const dsa = { skillId: "dsa", name: "DSA", minLevel: 2 };
  it("says an open fresher opening needs nothing", () => {
    expect(needsLine({ skills: [], minTenureMonths: 0, fresher: true })).toBe(
      "No Skills needed · Open to every Background",
    );
  });

  it("lists Skills and Tenure", () => {
    expect(needsLine({ skills: [dsa], minTenureMonths: 0 })).toBe("Needs DSA 2+ · Freshers welcome");
    expect(needsLine({ skills: [dsa], minTenureMonths: 12 })).toBe("Needs DSA 2+ · 12 months of Tenure");
  });
});
