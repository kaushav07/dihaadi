import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { FESTIVAL_IDS } from "../seasons/festivals";
import { zoneById } from "../world/zones";
import {
  earnStamps,
  LINE_ENDS,
  latestStamps,
  MEERUT_STATIONS,
  PASSPORT_LANDMARKS,
  type PassportFacts,
  passportPages,
  STAMP_ART,
  STAMPS,
  stampById,
} from "./stamps";

const none = (): PassportFacts => ({
  stamps: { places: new Set(), zones: new Set(), dishes: new Set() },
  plans: new Set(),
  friendsMaxed: 0,
  salaries: 0,
  promotions: 0,
  haggles: 0,
  livedMs: 0,
  festivalsToday: [],
  events: new Set(),
});

const page = (id: string) => STAMPS.filter((s) => s.page === id);

describe("Delhi Passport stamps", () => {
  it("has unique ids and art only from the stamp tile block", () => {
    expect(new Set(STAMPS.map((s) => s.id)).size).toBe(STAMPS.length);
    for (const s of STAMPS) expect(Object.values(STAMP_ART)).toContain(s.art);
    for (const art of Object.values(STAMP_ART)) {
      expect(art).toBeGreaterThanOrEqual(736);
      expect(art).toBeLessThanOrEqual(751);
    }
  });

  it("has 20 famous food spots, Murthal included", () => {
    expect(page("food")).toHaveLength(20);
    for (const id of ["food:parathe", "food:tilla-momos", "food:bengali-chaat", "food:jama-kebab", "food:murthal"])
      expect(stampById(id), id).toBeDefined();
  });

  it("has the seven big landmarks, all real Zones", () => {
    expect(PASSPORT_LANDMARKS).toHaveLength(7);
    for (const id of PASSPORT_LANDMARKS) expect(zoneById(id)?.kind, id).toBe("landmark");
  });

  it("has a first-festival stamp for every festival", () => {
    for (const id of FESTIVAL_IDS) expect(stampById(`festival:${id}`), id).toBeDefined();
  });

  it("knows Meerut's Namo Bharat stations and every metro line's ends", () => {
    const rrts = ncrMap.lines.find((l) => l.id === "namo-bharat");
    for (const s of MEERUT_STATIONS) expect(rrts?.stations).toContain(s);
    expect(LINE_ENDS).toContain("samaypur-badli");
    expect(LINE_ENDS).toContain("dwarka-sector-21");
    expect(LINE_ENDS).not.toContain("modipuram");
  });

  it("earns nothing on day one", () => {
    expect(earnStamps({}, none(), 1).fresh).toEqual([]);
  });

  it("earns from stamps, money, career, friends, events and festivals", () => {
    const f = none();
    f.stamps = {
      places: new Set(["station:begumpul", "station:rajiv-chowk"]),
      zones: new Set(["india-gate"]),
      dishes: new Set(["parathe"]),
    };
    f.plans = new Set(["murthal"]);
    f.friendsMaxed = 5;
    f.salaries = 1;
    f.promotions = 1;
    f.haggles = 2;
    f.livedMs = 12 * 86_400_000;
    f.festivalsToday = ["diwali"];
    f.events = new Set(["baraat"]);
    const { fresh, passport } = earnStamps({}, f, 42);
    expect(fresh.sort()).toEqual(
      [
        "metro:first-ride",
        "metro:meerut",
        "food:parathe",
        "food:murthal",
        "landmark:india-gate",
        "life:first-salary",
        "life:first-promotion",
        "life:anniversary",
        "life:first-haggle",
        "festival:diwali",
        "social:bhai-log",
        "social:wedding",
      ].sort(),
    );
    expect(passport["festival:diwali"]).toBe(42);
  });

  it("keeps an earned stamp and its date, even when the fact is gone (the festival ended)", () => {
    const f = none();
    f.festivalsToday = ["holi"];
    const first = earnStamps({}, f, 10);
    const later = earnStamps(first.passport, none(), 99);
    expect(later.fresh).toEqual([]);
    expect(later.passport["festival:holi"]).toBe(10);
    const view = passportPages(later.passport, none()).find((p) => p.id === "life");
    const holi = view?.stamps.find((s) => s.id === "festival:holi");
    expect(holi).toMatchObject({ earnedAt: 10, have: 1, need: 1 });
    expect(view?.earned).toBe(1);
  });

  it("shows progress toward stamps not yet earned", () => {
    const f = none();
    f.friendsMaxed = 3;
    f.livedMs = 4.5 * 86_400_000;
    const pages = passportPages({}, f);
    const stamp = (id: string) => pages.flatMap((p) => p.stamps).find((s) => s.id === id);
    expect(stamp("social:bhai-log")).toMatchObject({ have: 3, need: 5, earnedAt: null });
    expect(stamp("life:anniversary")).toMatchObject({ have: 4, need: 12 });
  });

  it("counts a line as ridden at two of its stations", () => {
    const f = none();
    f.stamps = { ...f.stamps, places: new Set(["station:rithala", "station:shaheed-sthal"]) };
    const every = passportPages({}, f)
      .flatMap((p) => p.stamps)
      .find((s) => s.id === "metro:every-line");
    expect(every?.have).toBe(1);
  });

  it("lists the latest stamps first", () => {
    const got = latestStamps({ "food:parathe": 5, "landmark:india-gate": 9, "gone:old": 99 }, 5).map((s) => s.id);
    expect(got).toEqual(["landmark:india-gate", "food:parathe"]);
  });
});
