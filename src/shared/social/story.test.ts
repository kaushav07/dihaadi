import { describe, expect, it } from "vitest";
import { FRIENDS } from "./friends";
import { friendInbox } from "./inbox";
import {
  CHAPTERS,
  chapterClaimId,
  currentChapter,
  goalMet,
  goalProgress,
  homeOf,
  STORY_FACTS,
  tellChapter,
  tellLine,
} from "./story";

describe("story chapters", () => {
  it("runs 12 chapters in order, each with a scene, a goal and a reward", () => {
    expect(CHAPTERS.length).toBe(12);
    CHAPTERS.forEach((c, i) => {
      expect(c.n).toBe(i + 1);
      expect(c.scene.length).toBeGreaterThan(0);
      expect(c.goal.all.length).toBeGreaterThan(0);
      expect(c.reward).toBeGreaterThan(0);
      for (const group of c.goal.all) for (const g of group) expect(STORY_FACTS).toContain(g.fact);
    });
    // Chapter 1 happens wherever the Player lives (filled in by tellChapter).
    expect(CHAPTERS[0]?.where).toBe("{area}");
    expect(CHAPTERS[7]?.title).toContain("Cyber City");
    expect(CHAPTERS.at(-1)?.title).toBe("Ek Saal, {area}");
  });

  it("gates the later chapters on a big buy, a wedding, a family visit and a year in Delhi", () => {
    const later = CHAPTERS.slice(8);
    const grind = { daysWorked: 500, bankBalance: 1_000_000, promotions: 2, jobSwitches: 2, houseMoves: 2 };
    for (const c of later) expect(goalMet(c.goal, grind), `chapter ${c.n}`).toBe(false);
    const [buy, wedding, visit, year] = later;
    if (!buy || !wedding || !visit || !year) throw new Error("chapters missing");
    expect(goalMet(buy.goal, { bigPurchases: 1 })).toBe(true);
    expect(goalMet(wedding.goal, { weddingsAttended: 1 })).toBe(true);
    expect(goalMet(visit.goal, { familyVisits: 1 })).toBe(true);
    expect(goalMet(year.goal, { daysInDelhi: 364 })).toBe(false);
    expect(goalMet(year.goal, { daysInDelhi: 365 })).toBe(true);
  });

  it("opens gates on any fact in a group, and needs every group", () => {
    const goal = {
      text: "",
      all: [
        [{ fact: "cyberCityVisits", atLeast: 1 }],
        [
          { fact: "appraisals", atLeast: 1 },
          { fact: "daysWorked", atLeast: 40 },
        ],
      ],
    } as const;
    expect(goalMet(goal, {})).toBe(false);
    expect(goalMet(goal, { daysWorked: 40 })).toBe(false);
    expect(goalMet(goal, { daysWorked: 40, cyberCityVisits: 1 })).toBe(true);
    expect(goalMet(goal, { appraisals: 1, cyberCityVisits: 1 })).toBe(true);
  });

  it("waits for a real appraisal, switch, move and promotion, not days or savings", () => {
    const [appraisal, change, move, last] = [CHAPTERS[4], CHAPTERS[5], CHAPTERS[6], CHAPTERS[7]];
    if (!appraisal || !change || !move || !last) throw new Error("chapters missing");
    const grind = { daysWorked: 500, bankBalance: 1_000_000, cyberCityVisits: 1 };
    for (const c of [appraisal, change, move, last]) expect(goalMet(c.goal, grind)).toBe(false);
    expect(goalMet(appraisal.goal, { appraisals: 1 })).toBe(true);
    expect(goalMet(change.goal, { jobSwitches: 1 })).toBe(true);
    expect(goalMet(move.goal, { houseMoves: 1 })).toBe(true);
    expect(goalMet(last.goal, { promotions: 1 })).toBe(false);
    expect(goalMet(last.goal, { promotions: 1, cyberCityVisits: 1 })).toBe(true);
  });

  it("shows progress by the closest gate", () => {
    const tour = CHAPTERS[3];
    if (!tour) throw new Error("chapter missing");
    expect(goalProgress(tour.goal, { placesVisited: 3, dishesEaten: 5 })).toEqual([
      { have: 3, need: 8 },
      { have: 2, need: 2 },
    ]);
  });

  it("plays the first chapter not done", () => {
    expect(currentChapter(new Set())?.n).toBe(1);
    expect(currentChapter(new Set([1, 2]))?.n).toBe(3);
    expect(currentChapter(new Set(CHAPTERS.map((c) => c.n)))).toBeNull();
    expect(chapterClaimId(3)).toBe("story:3");
  });
});

describe("tellChapter", () => {
  it("fills every placeholder from the Player's home and company", () => {
    const home = { kind: "single-room" as const, areaName: "Mayur Vihar", rent: 9000, companyName: "Infosus" };
    for (const ch of CHAPTERS) {
      expect(JSON.stringify(tellChapter(ch, home)), `chapter ${ch.n}`).not.toMatch(/\{\w+\}/);
    }
    const year = CHAPTERS.at(-1);
    if (!year) throw new Error("no last chapter");
    expect(JSON.stringify(tellChapter(year, home))).toContain("Infosus, Mayur Vihar");
    expect(tellLine("{company} ki salary", { ...home, companyName: undefined })).toBe("naukri ki salary");
    const first = CHAPTERS[0];
    if (!first) throw new Error("no chapter 1");
    const told = tellChapter(first, home);
    expect(told.title).toBe("Mayur Vihar ka kamra");
    expect(JSON.stringify(told.scene)).toContain("₹9,000");
  });
});

describe("homeOf and tellLine", () => {
  it("reads a single room in the chosen Area at that city's room rent", () => {
    expect(homeOf({ areaId: "greater-noida-west", cityId: "greater-noida" })).toEqual({
      kind: "single-room",
      areaName: "Greater Noida West",
      rent: 7_000,
    });
  });

  it("follows the Ghar lease once the Player has moved", () => {
    const home = homeOf(
      { areaId: "greater-noida-west", cityId: "greater-noida" },
      { kind: "2bhk-share", areaId: "greater-noida-alpha-1", rent: 14_500 },
    );
    expect(home).toEqual({ kind: "2bhk-share", areaName: "Alpha 1", rent: 14_500 });
    expect(tellLine("{area} ka {home}, {landlord}, {aunty}, rent {rent}", home)).toBe(
      "Alpha 1 ka flat, Landlord Uncle, Bagal wali Aunty, rent ₹14,500",
    );
  });

  it("only says PG when the Player lives in one", () => {
    const pg = { kind: "pg" as const, areaName: "Laxmi Nagar", rent: 8_000 };
    const room = { kind: "single-room" as const, areaName: "Laxmi Nagar", rent: 8_000 };
    expect(tellLine("Aaj {aunty} ne paneer banaya.", pg)).toBe("Aaj PG Aunty ne paneer banaya.");
    expect(tellLine("Aaj {aunty} ne paneer banaya.", room)).toBe("Aaj Makaan-maalkin Aunty ne paneer banaya.");
  });

  it("leaves no placeholder and no fixed PG, Sector 62 or rent in Bunty's words", () => {
    const home = { kind: "1rk" as const, areaName: "Rohini", rent: 11_000 };
    const bunty = FRIENDS.find((f) => f.id === "bunty");
    if (!bunty) throw new Error("no Bunty");
    const threads = friendInbox({ points: { bunty: 400 }, plans: [], loan: null, dayKey: "2026-06-01" });
    const words = [
      bunty.role,
      bunty.whereHint,
      ...Object.values(bunty.lines).flat(),
      ...threads.flatMap((t) => t.messages.map((m) => m.text)),
    ];
    for (const w of words) {
      const told = tellLine(w, home);
      expect(told, w).not.toMatch(/\{(area|home|landlord|aunty|rent)\}/);
    }
    const buntyWords = [bunty.role, bunty.whereHint, ...Object.values(bunty.lines).flat()].join(" ");
    expect(buntyWords).not.toMatch(/\bPG\b|Sector 62|9,000/);
    expect(tellLine(bunty.role, home)).toBe("Padosi (1RK wala, Rohini)");
  });
});
