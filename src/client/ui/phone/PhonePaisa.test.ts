import { describe, expect, it } from "vitest";
import { bachatLine } from "./PhonePaisa";

describe("bachatLine", () => {
  it("nudges a Player who has never haggled", () => {
    expect(bachatLine(undefined)).toContain("zero");
    expect(bachatLine({ bachat: 0, deals: 0, best: null })).toContain("Sarojini");
  });

  it("totals the bachat and names the best deal", () => {
    expect(bachatLine({ bachat: 450, deals: 3, best: { item: "Export surplus tee", saved: 170 } })).toBe(
      "Bazaar bachat: ₹450 over 3 deals 🤝. Best: Export surplus tee, ₹170 bachaye.",
    );
    expect(bachatLine({ bachat: 90, deals: 1, best: null })).toContain("1 deal 🤝");
  });
});
