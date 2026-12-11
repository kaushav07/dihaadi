import { describe, expect, it } from "vitest";
import { ncrMap } from "./map";
import {
  AUTO_RANGE_KM,
  isNightCharge,
  MAX_DESTINATIONS,
  MAX_HAGGLES,
  meterFare,
  NIGHT_MULTIPLIER,
  rideDestinations,
  rideKm,
  rideMinutes,
  rideQuote,
  rideSeed,
} from "./ride";
import type { Place } from "./travel";

const rajivChowk: Place = { kind: "station", id: "rajiv-chowk" };
const cyberCity: Place = { kind: "hub", id: "cyber-city" };
const home: Place = { kind: "home" };

describe("ride distances", () => {
  it("measures kilometres on the map", () => {
    expect(rideKm(ncrMap, rajivChowk, cyberCity, "laxmi-nagar")).toBeCloseTo(25, 0);
    expect(rideKm(ncrMap, rajivChowk, { kind: "station", id: "nowhere" }, "laxmi-nagar")).toBeNull();
  });

  it("offers the nearest places in range, nearest first, never here", () => {
    const list = rideDestinations(ncrMap, rajivChowk, "laxmi-nagar", "auto");
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(MAX_DESTINATIONS.auto);
    expect(list.every((d) => d.km <= AUTO_RANGE_KM)).toBe(true);
    expect(list.some((d) => d.place.kind === "station" && d.place.id === "rajiv-chowk")).toBe(false);
    const kms = list.map((d) => d.km);
    expect([...kms].sort((a, b) => a - b)).toEqual(kms);
  });

  it("always offers Home when it is in range", () => {
    const list = rideDestinations(ncrMap, { kind: "station", id: "laxmi-nagar" }, "laxmi-nagar", "auto");
    expect(list.some((d) => d.place.kind === "home")).toBe(true);
    const far = rideDestinations(ncrMap, cyberCity, "laxmi-nagar", "auto");
    expect(far.some((d) => d.place.kind === "home")).toBe(false);
  });

  it("a Ubar goes further than an auto", () => {
    const ubar = rideDestinations(ncrMap, home, "laxmi-nagar", "ubar");
    expect(ubar.length).toBe(MAX_DESTINATIONS.ubar);
  });
});

describe("fares", () => {
  it("runs the meter like Delhi: ₹30 for 1.5 km, then ₹11 a km", () => {
    expect(meterFare(1)).toBe(30);
    expect(meterFare(1.5)).toBe(30);
    expect(meterFare(5.5)).toBe(74);
  });

  it("charges the night rate from 23:00 to 06:00", () => {
    expect(isNightCharge(22.9)).toBe(false);
    expect(isNightCharge(23)).toBe(true);
    expect(isNightCharge(2)).toBe(true);
    expect(isNightCharge(6)).toBe(false);
  });

  it("takes longer for longer rides", () => {
    expect(rideMinutes(10, "auto")).toBeGreaterThan(rideMinutes(2, "auto"));
    expect(rideMinutes(5, "ubar")).toBeGreaterThan(rideMinutes(5, "auto"));
  });
});

describe("haggling", () => {
  const base = { km: 6, hour: 14, mode: "auto" as const };
  const seeds = Array.from({ length: 200 }, (_, i) => rideSeed("p1", rajivChowk, cyberCity, i % 16, `2027-03-${i}`));

  it("asks over the meter at first", () => {
    for (const seed of seeds) {
      const q = rideQuote({ ...base, seed, haggles: 0 });
      expect(q.outcome).toBe("ask");
      expect(q.fare).toBeGreaterThan(q.meter);
      expect(q.fare % 5).toBe(0);
    }
  });

  it("gives the same answer to the same seed", () => {
    const seed = seeds[0] as string;
    expect(rideQuote({ ...base, seed, haggles: 2 })).toEqual(rideQuote({ ...base, seed, haggles: 2 }));
  });

  it("never goes under the meter, and haggling never raises the fare", () => {
    for (const seed of seeds) {
      const ask = rideQuote({ ...base, seed, haggles: 0 });
      for (let h = 1; h <= MAX_HAGGLES; h++) {
        const q = rideQuote({ ...base, seed, haggles: h });
        expect(q.fare).toBeLessThanOrEqual(ask.fare);
        expect(q.fare).toBeGreaterThanOrEqual(Math.round(q.meter / 5) * 5);
      }
    }
  });

  it("sometimes agrees, sometimes says the meter is broken, sometimes refuses", () => {
    const outcomes = new Set(seeds.map((seed) => rideQuote({ ...base, seed, haggles: 1 }).outcome));
    expect(outcomes).toEqual(new Set(["agreed", "meter-kharab", "refused"]));
  });

  it("stays refused once he refuses", () => {
    for (const seed of seeds) {
      if (rideQuote({ ...base, seed, haggles: 1 }).outcome === "refused")
        expect(rideQuote({ ...base, seed, haggles: 2 }).outcome).toBe("refused");
    }
  });

  it("caps the haggles", () => {
    expect(rideQuote({ ...base, seed: "x", haggles: 9 }).haggles).toBe(MAX_HAGGLES);
  });

  it("charges dedh guna at night", () => {
    const day = rideQuote({ ...base, seed: "x", haggles: 0 });
    const night = rideQuote({ ...base, hour: 1, seed: "x", haggles: 0 });
    expect(night.night).toBe(true);
    expect(night.meter).toBe(Math.round(meterFare(6) * NIGHT_MULTIPLIER));
    expect(night.fare).toBeGreaterThan(day.fare);
  });

  it("Ubar has a fixed price with a night surge and no haggling", () => {
    const day = rideQuote({ ...base, mode: "ubar", seed: "x", haggles: 2 });
    expect(day.haggles).toBe(0);
    expect(day.fare).toBe(day.meter);
    expect(rideQuote({ ...base, mode: "ubar", hour: 23.5, seed: "x", haggles: 0 }).fare).toBeGreaterThan(day.fare);
  });
});

describe("weather fares", () => {
  const base = { km: 8, hour: 12, mode: "auto" as const, haggles: 0, seed: "rain" };

  it("puts the meter up in the rain, and says so", () => {
    const dry = rideQuote(base);
    const wet = rideQuote({ ...base, weather: 1.25 });
    expect(wet.meter).toBeGreaterThan(dry.meter);
    expect(wet.fare).toBeGreaterThanOrEqual(dry.fare);
    expect(wet.weather).toBe(1.25);
    expect(dry.weather).toBeUndefined();
    expect(rideQuote({ ...base, weather: 1 })).toEqual(dry);
  });

  it("surges Ubar too", () => {
    expect(rideQuote({ ...base, mode: "ubar", weather: 1.4 }).fare).toBeGreaterThan(
      rideQuote({ ...base, mode: "ubar" }).fare,
    );
  });
});
