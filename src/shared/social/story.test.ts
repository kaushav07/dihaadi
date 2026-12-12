import { describe, expect, it } from "vitest";
import { CHAPTERS, chapterClaimId, currentChapter, goalMet, goalProgress, STORY_FACTS, tellChapter } from "./story";

describe("story chapters", () => {
  it("runs 6 to 8 chapters in order, each with a scene, a goal and a reward", () => {
    expect(CHAPTERS.length).toBeGreaterThanOrEqual(6);
    expect(CHAPTERS.length).toBeLessThanOrEqual(8);
    CHAPTERS.forEach((c, i) => {
      expect(c.n).toBe(i + 1);
      expect(c.scene.length).toBeGreaterThan(0);
      expect(c.goal.all.length).toBeGreaterThan(0);
      expect(c.reward).toBeGreaterThan(0);
      for (const group of c.goal.all) for (const g of group) expect(STORY_FACTS).toContain(g.fact);
    });
    // Chapter 1 happens wherever the Player lives (filled in by tellChapter).
    expect(CHAPTERS[0]?.where).toBe("{area}");
    expect(CHAPTERS.at(-1)?.title).toContain("Cyber City");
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
  it("fills every placeholder from the Player's home", () => {
    const home = { kind: "single-room" as const, areaName: "Mayur Vihar", rent: 9000 };
    for (const ch of CHAPTERS) {
      expect(JSON.stringify(tellChapter(ch, home)), `chapter ${ch.n}`).not.toMatch(/\{(area|home|landlord|rent)\}/);
    }
    const first = CHAPTERS[0];
    if (!first) throw new Error("no chapter 1");
    const told = tellChapter(first, home);
    expect(told.title).toBe("Mayur Vihar ka kamra");
    expect(JSON.stringify(told.scene)).toContain("₹9,000");
  });
});
