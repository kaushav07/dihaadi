import { describe, expect, it } from "vitest";
import { gameToReal } from "./clock";
import { ncrMap } from "./map";
import { metroNetwork } from "./metro";
import { rideMinutes } from "./ride";
import {
  CHALLANS,
  cityOf,
  DRIVE_MAX_STATIONS,
  DRIVE_RANGE_KM,
  driveChallans,
  driveDestinations,
  driveKm,
  driveMinutes,
  fillUp,
  fuelFor,
  fuelNeeded,
  fuelPrice,
  impoundDue,
  licenceTest,
  listingsFor,
  listingsLeft,
  listingWeek,
  MODELS,
  parkingFee,
  passesLicence,
  rcTransferFee,
  resaleQuote,
  tankMilli,
  unsoldListings,
} from "./vehicle";

describe("own vehicle", () => {
  it("prices fuel by city at NCR rates", () => {
    expect(fuelPrice("petrol", "delhi")).toBeCloseTo(102.12);
    expect(fuelPrice("cng", "noida")).toBeGreaterThan(fuelPrice("cng", "delhi"));
    expect(fuelPrice("petrol", "atlantis")).toBe(fuelPrice("petrol", "delhi"));
  });

  it("knows which city a place is in", () => {
    expect(cityOf(ncrMap, { kind: "hub", id: "cyber-city" }, "laxmi-nagar")).toBe("gurugram");
    expect(cityOf(ncrMap, { kind: "home" }, "laxmi-nagar")).toBe("delhi");
    expect(cityOf(ncrMap, { kind: "station", id: "rajiv-chowk" }, "laxmi-nagar")).toBe("delhi");
  });

  it("fills a tank to the brim, and sells fuel by the rupee", () => {
    const full = fillUp("activa", 0, "delhi");
    expect(full.milli).toBe(tankMilli("activa"));
    expect(full.rupees).toBe(Math.ceil(5.3 * 102.12));
    expect(fillUp("activa", tankMilli("activa"), "delhi")).toEqual({ milli: 0, rupees: 0 });
    expect(fuelFor("activa", 0, "delhi", 100)).toBe(Math.floor((100 / 102.12) * 1000));
    expect(fuelFor("activa", tankMilli("activa") - 10, "delhi", 500)).toBe(10);
  });

  it("is quicker than the metro or an auto across town, and burns fuel", () => {
    const from = { kind: "home" as const };
    const to = { kind: "hub" as const, id: "connaught-place" };
    const km = driveKm(ncrMap, from, to, "laxmi-nagar");
    if (km === null) throw new Error("no km");
    expect(driveMinutes("activa", km)).toBeLessThan(rideMinutes(km / 1.2, "auto"));
    const metro = metroNetwork(ncrMap).route("laxmi-nagar", "rajiv-chowk");
    expect(driveMinutes("splendor", km)).toBeLessThan((metro?.minutes ?? 0) + 20);
    expect(fuelNeeded("activa", 45)).toBe(1000);
    expect(fuelNeeded("wagonr", 14)).toBe(500);
  });

  it("charges parking at lots only, dearer at malls, markets and CP, free at Home", () => {
    const plain = { kind: "station", id: "shadipur" } as const;
    const cp = { kind: "hub", id: "connaught-place" } as const;
    const mall = { kind: "station", id: "saket" } as const;
    const market = { kind: "station", id: "sarojini-nagar" } as const;
    expect(parkingFee("alto", "lot", plain)).toBe(50);
    expect(parkingFee("alto", "lot", cp)).toBe(80);
    expect(parkingFee("alto", "lot", mall)).toBe(100);
    expect(parkingFee("activa", "lot", market)).toBe(30);
    expect(parkingFee("alto", "lot", { kind: "home" })).toBe(0);
    expect(parkingFee("alto", "street", cp)).toBe(0);
  });

  it("issues only the challans that apply, the same way for the same drive", () => {
    const lawful = {
      model: "activa" as const,
      helmet: true,
      pucValid: true,
      insured: true,
      parking: "lot" as const,
      licensed: true,
      rcTransferred: true,
    };
    const reckless = {
      model: "activa" as const,
      helmet: false,
      pucValid: false,
      insured: false,
      parking: "street" as const,
      licensed: false,
      rcTransferred: false,
    };
    let caught = 0;
    for (let i = 0; i < 200; i++) {
      const fine = driveChallans({ seed: `s${i}`, ...lawful });
      expect(fine.every((o) => o === "red-light")).toBe(true);
      caught += driveChallans({ seed: `s${i}`, ...reckless }).length;
    }
    expect(caught).toBeGreaterThan(100);
    expect(driveChallans({ seed: "x", ...reckless })).toEqual(driveChallans({ seed: "x", ...reckless }));
    expect(driveChallans({ seed: "x", ...lawful, model: "alto", helmet: false })).not.toContain("no-helmet");
    expect(CHALLANS["puc-expired"].amount).toBe(10000);
    expect(CHALLANS["no-licence"].amount).toBe(5000);
  });

  it("stops unlicensed drivers and RCs in the seller's name at checkpoints, sometimes", () => {
    const base = { model: "alto" as const, helmet: false, pucValid: true, insured: true, parking: "lot" as const };
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++)
      for (const o of driveChallans({ seed: `c${i}`, ...base, licensed: false, rcTransferred: false })) seen.add(o);
    expect(seen.has("no-licence")).toBe(true);
    expect(seen.has("no-rc")).toBe(true);
    for (let i = 0; i < 100; i++) {
      const fine = driveChallans({ seed: `c${i}`, ...base, licensed: true, rcTransferred: true });
      expect(fine.filter((o) => o === "no-licence" || o === "no-rc")).toEqual([]);
    }
  });

  it("charges the towing fee, then custody per game day after the first two", () => {
    const towedAt = gameToReal({ year: 2027, month: 3, day: 1, hour: 10, minute: 0 });
    const day = (n: number) => gameToReal({ year: 2027, month: 3, day: 1 + n, hour: 10, minute: 0 });
    expect(impoundDue("activa", towedAt, towedAt)).toBe(200);
    expect(impoundDue("activa", towedAt, day(2))).toBe(200);
    expect(impoundDue("activa", towedAt, day(4))).toBe(600);
    expect(impoundDue("alto", towedAt, day(3))).toBe(900);
  });

  it("sets a learner's test of ten the same all day, and passes on six right", () => {
    const qs = licenceTest("p|car|2027-3-1");
    expect(qs).toHaveLength(10);
    expect(new Set(qs.map((q) => q.id)).size).toBe(10);
    expect(licenceTest("p|car|2027-3-1")).toEqual(qs);
    const right = Object.fromEntries(qs.map((q) => [q.id, q.answer]));
    expect(passesLicence(qs, right)).toBe(true);
    const [first] = qs;
    if (!first) throw new Error("no question");
    expect(passesLicence(qs, { ...right, [first.id]: (first.answer + 1) % first.options.length })).toBe(true);
    expect(passesLicence(qs, {})).toBe(false);
    const five = Object.fromEntries(qs.slice(0, 5).map((q) => [q.id, q.answer]));
    expect(passesLicence(qs, five)).toBe(false);
  });

  it("gives dealer listings the RC in your name, owner ones not", () => {
    for (const l of listingsFor("2027-3-0")) expect(l.rcTransferred).toBe(l.seller === "dealer");
    expect(rcTransferFee("activa")).toBeLessThan(rcTransferFee("alto"));
  });

  it("lists the same used vehicles all week, near their going price", () => {
    const week = listingWeek({ year: 2027, month: 3, day: 3 });
    expect(week).toBe(listingWeek({ year: 2027, month: 3, day: 7 }));
    expect(week).not.toBe(listingWeek({ year: 2027, month: 3, day: 8 }));
    const list = listingsFor(week);
    expect(list).toEqual(listingsFor(week));
    expect(new Set(list.map((l) => l.model)).size).toBe(4);
    for (const l of list) {
      expect(l.price).toBeGreaterThan(MODELS[l.model].price * 0.8);
      expect(l.price).toBeLessThan(MODELS[l.model].price * 1.35);
      expect(l.fuel).toBeLessThanOrEqual(tankMilli(l.model));
    }
  });
});

describe("resaleQuote", () => {
  const boughtAt = gameToReal({ year: 2027, month: 3, day: 3, hour: 10, minute: 0 });
  const later = (months: number) => gameToReal({ year: 2027, month: 3 + months, day: 3, hour: 10, minute: 0 });

  it("pays a haggled price for a nearly new buy", () => {
    const q = resaleQuote({ model: "activa", paid: 40000, boughtAt, now: boughtAt, challans: [] });
    expect(q).toEqual({ value: 36000, challansDue: 0, net: 36000 });
  });

  it("depreciates with each game month owned, down to a floor", () => {
    const at = (m: number) => resaleQuote({ model: "alto", paid: 160000, boughtAt, now: later(m), challans: [] }).value;
    expect(at(4)).toBeLessThan(at(0));
    expect(at(8)).toBeLessThan(at(4));
    expect(resaleQuote({ model: "alto", paid: 160000, boughtAt, now: boughtAt + 1e12, challans: [] }).value).toBe(
      48000,
    );
  });

  it("knocks off for challans and clears unpaid ones from the sale", () => {
    const challans = [
      { amount: 1000, paidAt: null },
      { amount: 500, paidAt: 1 },
    ];
    const q = resaleQuote({ model: "activa", paid: 40000, boughtAt, now: boughtAt, challans });
    expect(q.value).toBe(Math.floor((40000 * 0.9 * 0.94) / 500) * 500);
    expect(q.challansDue).toBe(1000);
    expect(q.net).toBe(q.value - 1000);
  });

  it("falls back to the model's going rate when the price paid was not kept", () => {
    const q = resaleQuote({ model: "splendor", paid: 0, boughtAt, now: boughtAt, challans: [] });
    expect(q.value).toBe(Math.floor((MODELS.splendor.price * 0.9) / 500) * 500);
  });
});

describe("driveDestinations", () => {
  it("reaches further than a cab, up to the drive range, with every hub in range", () => {
    const from = { kind: "hub", id: "connaught-place" } as const;
    const list = driveDestinations(ncrMap, from, "laxmi-nagar");
    expect(list.length).toBeGreaterThan(8);
    expect(Math.max(...list.map((d) => d.km))).toBeGreaterThan(25);
    expect(list.every((d) => d.km <= DRIVE_RANGE_KM)).toBe(true);
    expect(list.some((d) => d.place.kind === "home")).toBe(true);
    expect(list.filter((d) => d.place.kind === "station").length).toBeLessThanOrEqual(DRIVE_MAX_STATIONS);
    expect(list.some((d) => d.place.kind === "hub" && d.place.id === "connaught-place")).toBe(false);
  });
});

describe("listingsLeft", () => {
  const week = "2025-5-0";
  const all = listingsFor(week);
  const first = all[0] as (typeof all)[number];

  it("drops the listing the Player bought this week", () => {
    const left = listingsLeft(all, week, [{ model: first.model, year: first.year, boughtWeek: week }]);
    expect(left.some((l) => l.id === first.id)).toBe(false);
    expect(left.length).toBeLessThan(all.length);
  });

  it("keeps every listing for a gaadi bought another week, or none owned", () => {
    expect(listingsLeft(all, week, [{ model: first.model, year: first.year, boughtWeek: "2025-4-3" }])).toEqual(all);
    expect(listingsLeft(all, week, [])).toEqual(all);
  });
});

describe("unsoldListings", () => {
  it("drops the ads the Player already bought from, so OldX does not offer them again", () => {
    const listings = listingsFor("2025-5-0");
    const bought = listings[1];
    if (!bought) throw new Error("no listing");
    const left = unsoldListings(listings, [{ id: `player-1:${bought.id}` }]);
    expect(left).toHaveLength(listings.length - 1);
    expect(left.some((l) => l.id === bought.id)).toBe(false);
  });
});
