import { describe, expect, it } from "vitest";
import { courseLine } from "./Padhai";

describe("courseLine", () => {
  it("shows fees, hours and where the Skill will get to", () => {
    const c = { fee: 2499, hours: 6, skillName: "DSA", gain: 1, upTo: 4 };
    expect(courseLine({ ...c, level: 3 })).toBe("₹2,499 · 6 h · DSA 3 → 4");
    expect(courseLine({ ...c, level: 3.5 })).toBe("₹2,499 · 6 h · DSA 3 (50%) → 4");
    expect(courseLine({ ...c, level: 5 })).toBe("₹2,499 · 6 h · DSA 5 → 5");
  });
});
