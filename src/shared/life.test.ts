import { describe, expect, it } from "vitest";
import { startLife } from "./life";
import type { CollegeTier, Degree } from "./schema/backgrounds";
import type { Area } from "./schema/map";

const degree: Degree = {
  id: "btech-cse",
  name: "B.Tech CSE",
  description: "x",
  skills: { dsa: 3, backend: 2 },
  bankBalance: 8000,
};
const tier = (skillBonus: number, bankBonus: number): CollegeTier => ({
  id: "tier-x",
  name: "x",
  label: "x",
  description: "x",
  skillBonus,
  bankBonus,
});
const area: Area = { id: "laxmi-nagar", name: "Laxmi Nagar", cityId: "delhi", nearestStationIds: ["laxmi-nagar"] };
const now = new Date("2026-01-01T00:00:00Z");

describe("startLife", () => {
  it("starts in a single room in the chosen area", () => {
    const life = startLife({ degree, collegeTier: tier(0, 0) }, area, now);
    expect(life).toMatchObject({
      cityId: "delhi",
      areaId: "laxmi-nagar",
      homeKind: "single-room",
      createdAt: now,
      degreeId: "btech-cse",
      collegeTierId: "tier-x",
    });
  });

  it("adds the college tier bonus to every Skill and to the bank balance", () => {
    const life = startLife({ degree, collegeTier: tier(2, 4000) }, area, now);
    expect(life.skills).toEqual({ dsa: 5, backend: 4 });
    expect(life.bankBalance).toBe(12000);
  });

  it("keeps the degree as is for a tier with no bonus", () => {
    const life = startLife({ degree, collegeTier: tier(0, 0) }, area, now);
    expect(life.skills).toEqual({ dsa: 3, backend: 2 });
    expect(life.bankBalance).toBe(8000);
  });
});
