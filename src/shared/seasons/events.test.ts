import { describe, expect, it } from "vitest";
import { catalog } from "../shop";
import { NPC_SPRITES } from "../world/tiles";
import { possibleEvents, STREET_EVENT_IDS, STREET_EVENTS, streetEventAt } from "./events";
import { FESTIVAL_IDS, FESTIVALS } from "./festivals";
import { SEASONS } from "./season";
import { SEASON_STALLS } from "./stalls";

const day = { year: 2027, month: 11, day: 12 };

describe("street events", () => {
  it("is the same for the same place, day and hour", () => {
    for (let h = 0; h < 24; h++)
      expect(streetEventAt("area:laxmi-nagar", day, h)).toBe(streetEventAt("area:laxmi-nagar", day, h));
  });

  it("happens in some hours and not others", () => {
    const hours = [];
    for (let d = 1; d <= 20; d++)
      for (let h = 0; h < 24; h++) hours.push(streetEventAt("area:laxmi-nagar", { ...day, day: d }, h));
    const busy = hours.filter(Boolean).length;
    expect(busy).toBeGreaterThan(hours.length * 0.15);
    expect(busy).toBeLessThan(hours.length * 0.5);
  });

  it("keeps each event to its hours and places", () => {
    for (let d = 1; d <= 28; d++)
      for (let h = 0; h < 24; h++)
        for (const place of ["area:laxmi-nagar", "station:patel-chowk", "hub:cyber-city"]) {
          const e = streetEventAt(place, { ...day, day: d }, h);
          if (!e) continue;
          expect(h).toBeGreaterThanOrEqual(e.hours[0]);
          expect(h).toBeLessThan(e.hours[1]);
          if (e.id === "dharna") expect(place).toBe("station:patel-chowk");
          if (e.id === "vip-convoy") expect(place).not.toBe("hub:cyber-city");
        }
  });

  it("has no baraats in the monsoon", () => {
    for (let d = 1; d <= 28; d++)
      expect(possibleEvents("area:x", { year: 2027, month: 8, day: d }, 20).map(([id]) => id)).not.toContain("baraat");
  });

  it("has a dharna at Jantar Mantar some days", () => {
    let seen = false;
    for (let d = 1; d <= 28 && !seen; d++)
      for (let h = 10; h < 17; h++)
        if (streetEventAt("station:patel-chowk", { ...day, day: d }, h)?.id === "dharna") seen = true;
    expect(seen).toBe(true);
  });

  it("has a cast for each, using real sprites", () => {
    const sprites = new Set<number>(Object.values(NPC_SPRITES));
    for (const id of STREET_EVENT_IDS) {
      const e = STREET_EVENTS[id];
      expect(e.cast.length).toBeGreaterThan(0);
      for (const c of e.cast) {
        expect(sprites.has(c.sprite)).toBe(true);
        expect(c.lines.length).toBeGreaterThan(0);
      }
    }
    expect(STREET_EVENTS.baraat.joinable).toBe(true);
    expect(STREET_EVENTS["vip-convoy"].holdsTraffic).toBe(true);
  });
});

describe("stalls", () => {
  it("sell from real catalog menus", () => {
    for (const s of SEASONS) expect(catalog.vendors[SEASON_STALLS[s].vendor]).toBeDefined();
    for (const id of FESTIVAL_IDS) expect(catalog.vendors[FESTIVALS[id].stall]).toBeDefined();
  });

  it("sell what the season calls for", () => {
    expect(catalog.vendors[SEASON_STALLS.summer.vendor]).toEqual(expect.arrayContaining(["nimbu-pani", "gola", "aam"]));
    expect(catalog.vendors[SEASON_STALLS.monsoon.vendor]).toEqual(
      expect.arrayContaining(["pakode", "cutting-chai", "bhutta", "chhatri"]),
    );
    expect(catalog.vendors[SEASON_STALLS.winter.vendor]).toEqual(
      expect.arrayContaining(["cutting-chai", "gajak", "moongphali", "sweater"]),
    );
  });
});
