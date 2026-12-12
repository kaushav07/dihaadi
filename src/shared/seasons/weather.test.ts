import { describe, expect, it } from "vitest";
import {
  autoFareSurcharge,
  foggyDay,
  isWaterlogged,
  metroSlowdown,
  rainSpell,
  rideSurcharge,
  WEATHER_INFO,
  WEATHERS,
  weatherAt,
} from "./weather";

const days = (year: number, month: number) => Array.from({ length: 28 }, (_, i) => ({ year, month, day: i + 1 }));

describe("weatherAt", () => {
  it("is the same every time for the same day and hour", () => {
    for (const d of days(2027, 8)) for (let h = 0; h < 24; h++) expect(weatherAt(d, h)).toBe(weatherAt(d, h));
  });

  it("brings fog to winter mornings most January days, and never at noon", () => {
    const jan = days(2027, 1);
    const foggy = jan.filter((d) => weatherAt(d, 7) === "fog").length;
    expect(foggy).toBeGreaterThan(14);
    for (const d of jan) expect(weatherAt(d, 13)).toBe("sunny");
    for (const d of jan) expect(weatherAt(d, 7) === "fog").toBe(foggyDay(d));
  });

  it("has the loo on summer afternoons and breeze in spring", () => {
    expect(weatherAt({ year: 2027, month: 5, day: 10 }, 14)).toBe("heat");
    expect(weatherAt({ year: 2027, month: 5, day: 10 }, 9)).toBe("sunny");
    expect(weatherAt({ year: 2027, month: 3, day: 10 }, 12)).toBe("breeze");
  });

  it("rains in the monsoon on some days, inside the day's spell", () => {
    const aug = days(2027, 8);
    const wet = aug.filter((d) => rainSpell(d) !== null);
    expect(wet.length).toBeGreaterThan(5);
    expect(wet.length).toBeLessThan(28);
    for (const d of wet) {
      const spell = rainSpell(d);
      if (!spell) continue;
      expect(weatherAt(d, spell.start)).toBe("rain");
    }
    expect(rainSpell({ year: 2027, month: 1, day: 5 })).toBeNull();
  });

  it("can be forced into another season", () => {
    const d = { year: 2027, month: 12, day: 5 };
    expect(weatherAt(d, 14, "summer")).toBe("heat");
    expect(weatherAt(d, 12, "spring")).toBe("breeze");
  });

  it("never mentions smog", () => {
    expect(WEATHERS).not.toContain("smog");
    for (const w of WEATHERS) expect(WEATHER_INFO[w].name.toLowerCase()).not.toMatch(/smog|aqi|pollution/);
  });
});

describe("gameplay effects", () => {
  it("waterlogs about a third of streets once the rain starts, and only on rainy days", () => {
    const wet = days(2027, 7).find((d) => rainSpell(d));
    expect(wet).toBeDefined();
    if (!wet) return;
    const spell = rainSpell(wet);
    if (!spell) return;
    const places = Array.from({ length: 60 }, (_, i) => `area:place-${i}`);
    const flooded = places.filter((p) => isWaterlogged(p, wet, spell.start + 0.5)).length;
    expect(flooded).toBeGreaterThan(8);
    expect(flooded).toBeLessThan(40);
    expect(places.some((p) => isWaterlogged(p, wet, spell.start - 1))).toBe(false);
    expect(places.some((p) => isWaterlogged(p, { year: 2027, month: 1, day: 3 }, 12))).toBe(false);
  });

  it("makes autos dearer in the rain and the metro slower in fog", () => {
    expect(autoFareSurcharge("sunny", false)).toBe(1);
    expect(autoFareSurcharge("rain", false)).toBeGreaterThan(autoFareSurcharge("drizzle", false));
    expect(autoFareSurcharge("rain", true)).toBeGreaterThan(autoFareSurcharge("rain", false));
    expect(metroSlowdown("fog")).toBeGreaterThan(1);
    expect(metroSlowdown("clear")).toBe(1);
  });

  it("prices a ride in the rain as the street's weather says, for the phone and the Worker alike", () => {
    const wet = days(2027, 7).find((d) => rainSpell(d));
    const spell = wet && rainSpell(wet);
    if (!wet || !spell) throw new Error("no rainy day");
    const hour = spell.start + 0.5;
    const street = "area:laxmi-nagar";
    expect(rideSurcharge(street, wet, hour)).toBe(
      autoFareSurcharge(weatherAt(wet, hour), isWaterlogged(street, wet, hour)),
    );
    expect(rideSurcharge(street, wet, hour)).toBeGreaterThan(1);
    expect(rideSurcharge(street, { year: 2027, month: 1, day: 3 }, 14)).toBeLessThanOrEqual(1.1);
  });
});
