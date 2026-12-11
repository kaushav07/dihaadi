import { describe, expect, it } from "vitest";
import { legsFrom, linesAt, nextLeg } from "./journey";

describe("metro journey legs", () => {
  it("plans the legs from a station to the last one, with interchanges", () => {
    const legs = legsFrom("vaishali", "hauz-khas");
    expect(legs.length).toBeGreaterThan(1);
    expect(legs[0]).toMatchObject({ kind: "ride", lineId: "blue-branch", from: "vaishali" });
    expect(legs.at(-1)).toMatchObject({ to: "hauz-khas" });
  });

  it("has nothing left at the last station", () => {
    expect(legsFrom("hauz-khas", "hauz-khas")).toEqual([]);
    expect(nextLeg("hauz-khas", { finalStationId: "hauz-khas" })).toBeNull();
    expect(nextLeg("hauz-khas", null)).toBeNull();
  });

  it("knows the lines at an interchange", () => {
    expect(
      linesAt("rajiv-chowk")
        .map((l) => l.id)
        .sort(),
    ).toEqual(["blue", "yellow"]);
  });
});
