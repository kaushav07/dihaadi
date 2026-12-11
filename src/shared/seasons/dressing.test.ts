import { describe, expect, it } from "vitest";
import { catalog } from "../shop";
import { EMPTY, reachableFrom } from "../world/neighbourhood";
import { generateStreet } from "../world/street";
import { T } from "../world/tiles";
import { dressStreet, isPuddle } from "./dressing";
import { previewDate, worldDay } from "./today";

const place = { kind: "area", id: "laxmi-nagar" } as const;
const key = "area:laxmi-nagar";
const street = generateStreet(place);
const at = (date: string, preview = {}) => worldDay(key, previewDate(date) as number, preview);

const count = (deco: number[], frame: number) => deco.filter((d) => d === frame).length;

describe("dressStreet", () => {
  it("is the same every time for the same place and day", () => {
    const day = at("2027-10-29T20:00");
    expect(dressStreet(street, day, key)).toEqual(dressStreet(street, day, key));
  });

  it("never cuts off any tile that could be walked to", () => {
    const before = reachableFrom(street, street.spawn);
    for (const date of ["2027-01-13T19:00", "2027-10-09T12:00", "2027-10-29T20:00", "2027-08-10T12:00"])
      for (const event of ["baraat", "vip-convoy", "cricket", "magician", "cow", "kirtan"] as const) {
        const dressed = dressStreet(street, at(date, { event }), key);
        const after = reachableFrom(dressed, dressed.spawn);
        const solidNow = dressed.collide.filter((c, i) => c && !street.collide[i]).length;
        expect(after.size).toBe(before.size - solidNow);
        // Nobody stands on a solid tile or on top of anyone else.
        const spots = new Set<string>();
        for (const n of dressed.npcs) {
          expect(dressed.collide[n.tile.y * dressed.width + n.tile.x]).toBe(false);
          spots.add(`${n.tile.x},${n.tile.y}`);
        }
        expect(spots.size).toBe(dressed.npcs.length);
      }
  });

  it("brings out the season's hawker, who sells from the catalog", () => {
    for (const [date, vendor] of [
      ["2027-05-10T12:00", "Nimbu Pani Wala"],
      ["2027-08-10T12:00", "Pakode Wala"],
      ["2027-01-20T12:00", "Moongphali Wala"],
    ] as const) {
      const dressed = dressStreet(street, at(date, { event: "none" }), key);
      const hawker = dressed.npcs.find((n) => n.name === vendor);
      expect(hawker).toBeDefined();
      expect(catalog.vendors[vendor]).toBeDefined();
    }
  });

  it("puts up festival decorations and the festival's stall", () => {
    const diwali = dressStreet(street, at("2027-10-29T20:00", { event: "none" }), key);
    expect(count(diwali.deco, T.stringLights) + count(diwali.deco, T.marigoldGarland)).toBeGreaterThan(5);
    expect(count(diwali.deco, T.rangoli)).toBeGreaterThan(0);
    expect(diwali.npcs.some((n) => n.name === "Mithai Wala")).toBe(true);
    const lohri = dressStreet(street, at("2027-01-14T12:00", { event: "none" }), key);
    expect(count(lohri.deco, T.kite)).toBeGreaterThan(0);
    const holi = dressStreet(street, at("2027-03-22T12:00", { event: "none" }), key);
    expect(count(holi.deco, T.colourSplash)).toBeGreaterThan(5);
    const plain = dressStreet(street, at("2027-06-10T12:00", { event: "none" }), key);
    expect(count(plain.deco, T.stringLights)).toBe(0);
  });

  it("closes the road near Kartavya Path on Republic Day", () => {
    const cs = { kind: "station", id: "central-secretariat" } as const;
    const csKey = "station:central-secretariat";
    const base = generateStreet(cs);
    const rday = worldDay(csKey, previewDate("2027-01-26T10:00") as number, { event: "none" });
    const dressed = dressStreet(base, rday, csKey);
    expect(count(dressed.deco, T.barricade)).toBe(3);
    expect(dressed.npcs.some((n) => n.event === "road-closed")).toBe(true);
    expect(count(dressStreet(street, at("2027-01-26T10:00", { event: "none" }), key).deco, T.barricade)).toBe(0);
  });

  it("lights a bonfire on winter evenings only", () => {
    expect(count(dressStreet(street, at("2027-01-20T20:00", { event: "none" }), key).deco, T.bonfire)).toBe(1);
    expect(count(dressStreet(street, at("2027-01-20T13:00", { event: "none" }), key).deco, T.bonfire)).toBe(0);
  });

  it("brings the event's cast and props", () => {
    const baraat = dressStreet(street, at("2027-11-12T20:00", { event: "baraat" }), key);
    expect(baraat.event).toBe("baraat");
    expect(baraat.npcs.filter((n) => n.event === "baraat")).toHaveLength(4);
    expect(count(baraat.deco, T.ghodi)).toBe(1);
    const cow = dressStreet(street, at("2027-11-12T12:00", { event: "cow" }), key);
    const gaumata = cow.npcs.find((n) => n.event === "cow");
    expect(gaumata?.pose).toBe("sit");
    expect([T.road, T.roadDashH, T.roadDashV]).toContain(
      street.ground[(gaumata?.tile.y ?? 0) * street.width + (gaumata?.tile.x ?? 0)],
    );
  });

  it("puts puddles on the road when the street is waterlogged", () => {
    const wet = dressStreet(street, at("2027-08-10T12:00", { weather: "rain", event: "none" }), key);
    const puddles = wet.deco.map((d, i) => (d === T.puddle || d === T.puddleRipple ? i : -1)).filter((i) => i >= 0);
    expect(puddles.length).toBeGreaterThan(3);
    for (const i of puddles) {
      expect([T.road, T.roadDashH, T.roadDashV]).toContain(street.ground[i]);
      expect(street.deco[i]).toBe(EMPTY);
      expect(isPuddle(wet, { x: i % wet.width, y: Math.floor(i / wet.width) })).toBe(true);
    }
  });
});
