import { describe, expect, it } from "vitest";
import { ncrMap } from "../../shared/map";
import { metroNetwork } from "../../shared/metro";
import { HOME, type LocationView, type Place } from "../../shared/travel";
import { outletsFor } from "../../shared/world/outlets";
import { buildChoice, linesAt, shortLineName } from "./choice";

const network = metroNetwork(ncrMap);
const atHome: LocationView = { place: HOME, trip: null, now: 0 };
const choose = (place: Place, view: LocationView | null = atHome, home: string | null = "laxmi-nagar") =>
  buildChoice({
    map: ncrMap,
    network,
    place,
    name: "x",
    view,
    homeAreaId: home,
    outlets: outletsFor,
    newCity: true,
  });

describe("shortLineName", () => {
  it("drops the branch and the word Line", () => {
    expect(shortLineName("Blue Line (Vaishali branch)")).toBe("Blue");
    expect(shortLineName("Rapid Metro Gurugram")).toBe("Rapid Metro Gurugram");
  });
});

describe("linesAt", () => {
  it("lists each line once at an interchange", () => {
    const names = linesAt(ncrMap, { kind: "station", id: "rajiv-chowk" }, null).map((l) => l.name);
    expect(names.sort()).toEqual(["Blue", "Yellow"]);
  });
  it("uses a hub's nearest stations", () => {
    expect(linesAt(ncrMap, { kind: "hub", id: "connaught-place" }, null).length).toBeGreaterThan(0);
  });
  it("has nothing for Home without an Area", () => {
    expect(linesAt(ncrMap, HOME, null)).toEqual([]);
  });
});

describe("buildChoice", () => {
  it("plans the trip with the same fare the server charges", () => {
    const c = choose({ kind: "station", id: "rajiv-chowk" });
    expect(c.here).toBe(false);
    expect(c.plan?.fare).toBeGreaterThan(0);
    expect(c.plan?.lineNames.length).toBeGreaterThan(0);
    expect(c.outlets?.length).toBeGreaterThan(0);
    expect(c.newCity).toBe(true);
  });
  it("says when you are already there", () => {
    const c = choose(HOME);
    expect(c.here).toBe(true);
    expect(c.plan).toBeNull();
    expect(c.newCity).toBe(false);
  });
  it("plans nothing while travelling or signed out", () => {
    const trip = { from: HOME, to: HOME, departsAt: 0, arrivesAt: 1, fare: 0 };
    expect(choose({ kind: "hub", id: "cyber-city" }, { place: HOME, trip, now: 0 }).plan).toBeNull();
    expect(choose({ kind: "hub", id: "cyber-city" }, null, null).plan).toBeNull();
  });
});
