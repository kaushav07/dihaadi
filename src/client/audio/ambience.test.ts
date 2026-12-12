import { describe, expect, it } from "vitest";
import { ambienceFor, isOpenAir, roomSpot, streetSpot, zoneSpot } from "./ambience";

const noon = { hour: 12, weather: "sunny" as const };
const night = { hour: 23, weather: "clear" as const };
const dawn = { hour: 7, weather: "clear" as const };

describe("where the Player is, as a sound spot", () => {
  it("tells streets apart by how busy they are", () => {
    expect(streetSpot("residential")).toBe("street");
    expect(streetSpot("office")).toBe("busy-street");
    expect(streetSpot("station")).toBe("busy-street");
  });

  it("hears parks, gardens and forests as parks, malls as malls, markets as markets", () => {
    expect(zoneSpot({ kind: "market" })).toBe("market");
    expect(zoneSpot({ kind: "mall" })).toBe("mall");
    for (const category of ["park", "garden", "lake", "forest", "ridge", "wildlife", "zoo"])
      expect(zoneSpot({ kind: "landmark", landmark: { category } })).toBe("park");
    expect(zoneSpot({ kind: "landmark", landmark: { category: "fort" } })).toBe("landmark");
    expect(zoneSpot(undefined)).toBe("landmark");
  });

  it("knows a station's concourse from its platform, and offices from shops", () => {
    expect(roomSpot("station", "concourse")).toBe("concourse");
    expect(roomSpot("station", "platform")).toBe("platform");
    expect(roomSpot("office")).toBe("office");
    expect(roomSpot("outlet")).toBe("shop");
    expect(roomSpot("home")).toBe("home");
  });

  it("only counts the sky-open places as open air", () => {
    expect(isOpenAir("street")).toBe(true);
    expect(isOpenAir("park")).toBe(true);
    expect(isOpenAir("office")).toBe(false);
    expect(isOpenAir("mall")).toBe(false);
  });
});

describe("the ambience for a spot", () => {
  it("hums with traffic and the odd horn in a street, quieter at night", () => {
    const day = ambienceFor("street", noon);
    const late = ambienceFor("street", night);
    expect(day.traffic).toBeGreaterThan(0);
    expect(day.horns).toBeGreaterThan(0);
    expect(late.traffic as number).toBeLessThan(day.traffic as number);
    expect(late.horns as number).toBeLessThan(day.horns as number);
    expect(ambienceFor("busy-street", noon).traffic as number).toBeGreaterThan(day.traffic as number);
  });

  it("murmurs in a market", () => {
    const m = ambienceFor("market", noon);
    expect(m.crowd as number).toBeGreaterThan(0.5);
  });

  it("has birds in a park in the morning and crickets at night", () => {
    const morning = ambienceFor("park", dawn);
    const late = ambienceFor("park", night);
    expect(morning.birds as number).toBeGreaterThan(0.5);
    expect(morning.crickets ?? 0).toBe(0);
    expect(late.crickets as number).toBeGreaterThan(0.3);
    expect(late.birds ?? 0).toBe(0);
  });

  it("sounds like the metro on the concourse and the platform", () => {
    expect(ambienceFor("concourse", noon).hall).toBeGreaterThan(0);
    expect(ambienceFor("platform", noon).rumble as number).toBeGreaterThan(ambienceFor("concourse", noon).rumble ?? 0);
  });

  it("hums with AC and keyboards in an office, and plays a pad in a mall", () => {
    const office = ambienceFor("office", noon);
    expect(office.ac).toBeGreaterThan(0);
    expect(office.keys).toBeGreaterThan(0);
    expect(ambienceFor("mall", noon).muzak).toBeGreaterThan(0);
  });

  it("rains in the rain: loud outside, muffled inside, a drizzle softer", () => {
    const rain = { hour: 15, weather: "rain" as const };
    const out = ambienceFor("street", rain).rain as number;
    const inside = ambienceFor("office", rain).rain as number;
    expect(out).toBeGreaterThan(0.5);
    expect(inside).toBeGreaterThan(0);
    expect(inside).toBeLessThan(out);
    expect(ambienceFor("street", { hour: 15, weather: "drizzle" }).rain as number).toBeLessThan(out);
    expect(ambienceFor("street", noon).rain ?? 0).toBe(0);
    expect(ambienceFor("mall", rain).rain ?? 0).toBe(0);
  });

  it("is silent on the map", () => {
    expect(ambienceFor("map", noon)).toEqual({});
  });

  it("keeps every level between 0 and 1", () => {
    const spots = ["street", "busy-street", "market", "park", "landmark", "mall", "concourse", "platform"] as const;
    for (const spot of spots)
      for (let hour = 0; hour < 24; hour++)
        for (const v of Object.values(ambienceFor(spot, { hour, weather: "rain" }))) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
  });
});
