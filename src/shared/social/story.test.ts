import { describe, expect, it } from "vitest";
import { CHAPTERS, chapterClaimId, currentChapter, goalMet, goalProgress, STORY_FACTS } from "./story";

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
    expect(CHAPTERS[0]?.where).toContain("Sector 62");
    expect(CHAPTERS.at(-1)?.title).toContain("Cyber City");
  });

  it("opens gates on any fact in a group, and needs every group", () => {
    const appraisal = CHAPTERS[4];
    const last = CHAPTERS[7];
    if (!appraisal || !last) throw new Error("chapters missing");
    expect(goalMet(appraisal.goal, {})).toBe(false);
    expect(goalMet(appraisal.goal, { daysWorked: 40 })).toBe(true);
    expect(goalMet(appraisal.goal, { appraisals: 1 })).toBe(true);
    expect(goalMet(last.goal, { daysWorked: 200 })).toBe(false);
    expect(goalMet(last.goal, { daysWorked: 200, cyberCityVisits: 1 })).toBe(true);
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
