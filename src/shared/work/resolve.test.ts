import { describe, expect, it } from "vitest";
import { MS_PER_GAME_HOUR, startOfGameDay } from "../clock";
import { achievements } from "../linkedout";
import { roles } from "../roles";
import { skills } from "../skills";
import { approaches } from "./approaches";
import {
  achievementsEarned,
  applySkillGains,
  competence,
  outcomeLine,
  outcomeOf,
  skillGain,
  workQuality,
} from "./resolve";

const templates = roles.flatMap((r) => r.workItems);
const bugfix = templates.find((t) => t.id === "fix-prod-null-pointer");
if (!bugfix) throw new Error("missing template");
const byBook = approaches.find((a) => a.id === "by-the-book");
const hack = approaches.find((a) => a.id === "quick-hack");
const talk = approaches.find((a) => a.id === "sweet-talk");
if (!byBook || !hack || !talk) throw new Error("missing approach");

describe("approach data", () => {
  it("uses only existing Skills", () => {
    const ids = new Set(skills.map((s) => s.id));
    for (const a of approaches) if (a.skills !== "item") for (const s of a.skills) expect(ids, s).toContain(s);
  });
});

describe("workQuality", () => {
  const novice = { debugging: 1, backend: 1, communication: 1, "office-politics": 1, "stakeholder-management": 1 };
  const expert = { debugging: 9, backend: 9, communication: 9, "office-politics": 9, "stakeholder-management": 9 };
  const quality = (approach: typeof byBook, levels: Record<string, number>, seed = "p1:x") =>
    workQuality({ approach, template: bugfix, levels, seed });

  it("is seeded, so the same inputs give the same quality", () => {
    expect(quality(hack, novice)).toBe(quality(hack, novice));
  });

  it("stays between 0 and 100", () => {
    for (let n = 0; n < 200; n++)
      for (const a of approaches) expect(quality(a, expert, `s${n}`)).toBeLessThanOrEqual(100);
    for (let n = 0; n < 200; n++) for (const a of approaches) expect(quality(a, {}, `s${n}`)).toBeGreaterThanOrEqual(0);
  });

  it("rewards the right Skills: experts beat novices with every approach", () => {
    for (const a of approaches) expect(quality(a, expert)).toBeGreaterThan(quality(a, novice));
  });

  it("makes the best approach depend on the Skills", () => {
    const technical = { debugging: 9, backend: 9, communication: 0, "office-politics": 0, "stakeholder-management": 0 };
    const people = { debugging: 0, backend: 0, communication: 9, "office-politics": 9, "stakeholder-management": 9 };
    const best = (levels: Record<string, number>) => {
      const average = (a: typeof byBook) =>
        Array.from({ length: 40 }, (_, n) => quality(a, levels, `s${n}`)).reduce((x, y) => x + y, 0) / 40;
      return approaches.map((a) => [a.id, average(a)] as const).sort((x, y) => y[1] - x[1])[0]?.[0];
    };
    expect(best(technical)).toBe("by-the-book");
    expect(best(people)).toBe("sweet-talk");
  });

  it("favours the quick hack over the careful way when production is down", () => {
    const mid = { debugging: 3, backend: 3 };
    const calm = { ...bugfix, urgency: "low" as const };
    const avg = (a: typeof byBook, t: typeof bugfix) =>
      Array.from({ length: 40 }, (_, n) =>
        workQuality({ approach: a, template: t, levels: mid, seed: `s${n}` }),
      ).reduce((x, y) => x + y, 0) / 40;
    expect(avg(hack, bugfix) - avg(byBook, bugfix)).toBeGreaterThan(avg(hack, calm) - avg(byBook, calm));
  });

  it("caps competence at 1.2 and floors it at 0", () => {
    expect(competence(byBook, bugfix, { debugging: 100, backend: 100 })).toBe(1.2);
    expect(competence(byBook, bugfix, {})).toBe(0);
  });
});

describe("tiers and flavour text", () => {
  it("maps quality to outcomes", () => {
    expect([outcomeOf(100), outcomeOf(80), outcomeOf(79), outcomeOf(50), outcomeOf(49), outcomeOf(0)]).toEqual([
      "great",
      "great",
      "ok",
      "ok",
      "sloppy",
      "sloppy",
    ]);
  });

  it("picks a line from the approach for the tier", () => {
    expect(byBook.outcomes.ok).toContain(outcomeLine(byBook, "ok", "seed"));
  });
});

describe("skill gains", () => {
  it("shrinks as the Skill nears max and grows with quality and Urgency", () => {
    expect(skillGain(0, 10, 100, "medium")).toBe(0.2);
    expect(skillGain(5, 10, 100, "medium")).toBe(0.1);
    expect(skillGain(9, 10, 100, "medium")).toBe(0.02);
    expect(skillGain(0, 10, 50, "medium")).toBe(0.1);
    expect(skillGain(0, 10, 100, "critical")).toBeGreaterThan(skillGain(0, 10, 100, "low"));
  });

  it("never passes the maxLevel and gives nothing at the cap", () => {
    expect(skillGain(10, 10, 100, "critical")).toBe(0);
    const debugging = skills.find((s) => s.id === "debugging");
    const max = debugging?.maxLevel ?? 10;
    const { levels, gains } = applySkillGains({ debugging: max - 0.01 }, ["debugging"], 100, "critical");
    expect(levels.debugging).toBeLessThanOrEqual(max);
    expect(gains[0]?.gain).toBeLessThanOrEqual(0.01);
    expect(applySkillGains({ debugging: max }, ["debugging"], 100, "critical").levels.debugging).toBe(max);
  });

  it("raises only the Skills used, from zero if the Life lacks them", () => {
    const { levels, gains } = applySkillGains({ dsa: 4 }, ["debugging", "backend"], 80, "high");
    expect(levels.dsa).toBe(4);
    expect(levels.debugging).toBeGreaterThan(0);
    expect(gains.map((g) => g.skillId)).toEqual(["debugging", "backend"]);
  });
});

describe("achievementsEarned", () => {
  // 2027-04-02 is a Friday.
  const at = (day: number, hour: number) => startOfGameDay(2027, 4, day) + hour * (MS_PER_GAME_HOUR / 30) + 1000;

  it("only names Achievements that exist", () => {
    const ids = new Set(achievements.map((a) => a.id));
    const all = [
      ...achievementsEarned({ quality: 99, urgency: "critical", completedAt: at(2, 18) }),
      ...achievementsEarned({ quality: 99, urgency: "critical", completedAt: at(3, 3) }),
    ];
    for (const id of all) expect(ids, id).toContain(id);
  });

  it("awards Friday evening shipping, not on other days or for sloppy work", () => {
    expect(achievementsEarned({ quality: 60, urgency: "high", completedAt: at(2, 18) })).toContain(
      "shipped-payments-v2",
    );
    expect(achievementsEarned({ quality: 60, urgency: "high", completedAt: at(3, 18) })).not.toContain(
      "shipped-payments-v2",
    );
    expect(achievementsEarned({ quality: 30, urgency: "high", completedAt: at(2, 18) })).not.toContain(
      "shipped-payments-v2",
    );
  });

  it("awards fixing critical work in the small hours", () => {
    expect(achievementsEarned({ quality: 60, urgency: "critical", completedAt: at(3, 3) })).toContain(
      "production-hero",
    );
    expect(achievementsEarned({ quality: 60, urgency: "high", completedAt: at(3, 3) })).not.toContain(
      "production-hero",
    );
    expect(achievementsEarned({ quality: 60, urgency: "critical", completedAt: at(3, 12) })).not.toContain(
      "production-hero",
    );
  });

  it("awards flawless work", () => {
    expect(achievementsEarned({ quality: 96, urgency: "low", completedAt: at(5, 12) })).toEqual(["flawless-delivery"]);
    expect(achievementsEarned({ quality: 90, urgency: "low", completedAt: at(5, 12) })).toEqual([]);
  });
});
