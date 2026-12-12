import { describe, expect, it } from "vitest";
import { placeKey } from "./travel";
import { streetPoint, streetWalks, WALK_METRES_PER_MINUTE, walkBetween, walkExits, walkMinutes } from "./walks";

/** Map units per real km: 1625 a degree of latitude (data/map/README.md), 111.2 km a degree. */
const UNITS_PER_KM = 1625 / 111.2;
const pair = (a: string, b: string) => [a, b].sort().join(" ");

describe("street walks data", () => {
  it("joins streets that exist on the map", () => {
    for (const w of streetWalks) {
      expect(streetPoint(w.a), w.a).not.toBeNull();
      expect(streetPoint(w.b), w.b).not.toBeNull();
    }
  });

  it("never joins a street to itself or lists a pair twice", () => {
    const seen = new Set<string>();
    for (const w of streetWalks) {
      expect(w.a).not.toBe(w.b);
      const key = pair(w.a, w.b);
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });

  it("only joins places that are really next door: under 2.5 km apart on the map", () => {
    for (const w of streetWalks) {
      const a = streetPoint(w.a);
      const b = streetPoint(w.b);
      if (!a || !b) continue;
      const km = Math.hypot(a.x - b.x, a.y - b.y) / UNITS_PER_KM;
      expect(km, `${w.a} - ${w.b}`).toBeLessThan(2.5);
      // A walk is never shorter than the crow flies (with slack for the stylised grid).
      expect(w.metres / 1000, `${w.a} - ${w.b}`).toBeGreaterThan(km * 0.5);
    }
  });

  it("puts the two ends in different directions, so each exit has a side", () => {
    for (const w of streetWalks) {
      const a = streetPoint(w.a);
      const b = streetPoint(w.b);
      if (!a || !b) continue;
      expect(Math.abs(a.x - b.x) !== Math.abs(a.y - b.y), `${w.a} - ${w.b}`).toBe(true);
    }
  });

  it("has the walks Delhi actually walks", () => {
    for (const [a, b] of [
      ["area:lajpat-nagar", "area:defence-colony"],
      ["area:defence-colony", "station:south-extension"],
      ["hub:connaught-place", "station:janpath"],
      ["hub:chandni-chowk", "station:lal-quila"],
      ["area:hauz-khas", "station:green-park"],
      ["station:rajouri-garden", "station:tagore-garden"],
      ["hub:film-city", "hub:noida-sector-18"],
      ["area:lodhi-colony", "station:khan-market"],
      ["area:chanakyapuri", "station:lok-kalyan-marg"],
    ] as const) {
      expect(walkBetween(a, b), `${a} - ${b}`).not.toBeNull();
    }
  });
});

describe("walkExits", () => {
  it("goes both ways, out of opposite edges", () => {
    const there = walkBetween("area:lajpat-nagar", "area:defence-colony");
    const back = walkBetween("area:defence-colony", "area:lajpat-nagar");
    expect(there?.side).toBe("west");
    expect(back?.side).toBe("east");
    expect(there?.minutes).toBe(back?.minutes);
  });

  it("names where each exit leads and the place it is", () => {
    const exits = walkExits("area:defence-colony");
    expect(exits.map((e) => e.name).sort()).toEqual(["Jangpura", "Lajpat Nagar", "South Extension"]);
    const southEx = exits.find((e) => e.name === "South Extension");
    expect(southEx?.place).toEqual({ kind: "station", id: "south-extension" });
    expect(southEx && placeKey(southEx.place)).toBe(southEx?.key);
  });

  it("points Connaught Place down Janpath and Chandni Chowk east to the Red Fort", () => {
    expect(walkBetween("hub:connaught-place", "station:janpath")?.side).toBe("south");
    expect(walkBetween("hub:chandni-chowk", "station:lal-quila")?.side).toBe("east");
    expect(walkBetween("area:hauz-khas", "station:green-park")?.side).toBe("north");
  });

  it("has none for a street with no neighbours on foot", () => {
    expect(walkExits("station:rithala")).toEqual([]);
    expect(walkBetween("area:lajpat-nagar", "hub:cyber-city")).toBeNull();
  });
});

describe("walkMinutes", () => {
  it("takes the World Clock minutes of a steady walk, at least a few", () => {
    expect(walkMinutes(800)).toBe(Math.ceil(800 / WALK_METRES_PER_MINUTE));
    expect(walkMinutes(100)).toBe(3);
    expect(walkMinutes(1500)).toBeGreaterThan(walkMinutes(700));
  });
});
