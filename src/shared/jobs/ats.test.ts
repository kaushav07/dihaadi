import { describe, expect, it } from "vitest";
import { realToGame, startOfGameMonth } from "../clock";
import {
  ATS_DELAY_GAME_DAYS,
  atsDecidesAt,
  atsDecision,
  jdGap,
  KEYWORD_REJECTION_CHANCE,
  meetsJd,
  offerExpiresAt,
} from "./ats";
import type { Jd } from "./postings";

const jd: Jd = {
  roleId: "software-engineer",
  level: "mid",
  title: "Technology Analyst",
  skills: [
    { skillId: "dsa", minLevel: 4 },
    { skillId: "backend", minLevel: 2 },
  ],
  minTenureMonths: 12,
  ctc: 800_000,
  blurb: "We are a family.",
};

const strong = { skills: { dsa: 6, backend: 3 }, tenureMonths: 24 };

describe("atsDecision", () => {
  it("scores a CV that meets every requirement 100", () => {
    expect(atsDecision(strong, jd, "a").score).toBe(100);
  });

  it("scores partial matches in proportion: 70 for Skills, 30 for Tenure", () => {
    // DSA 2/4 = 0.5, backend 2/2 = 1 → Skills 0.75 → 52.5; Tenure 6/12 → 15.
    const d = atsDecision({ skills: { dsa: 2, backend: 2 }, tenureMonths: 6 }, jd, "a");
    expect(d.score).toBe(68);
    expect(d.outcome).toBe("rejected");
    expect(d.reason).toContain("Score 68/100. Short on: DSA 2 of 4, Tenure 6 of 12 months.");
  });

  it("counts a missing Skill as level 0", () => {
    const d = atsDecision({ skills: {}, tenureMonths: 12 }, jd, "a");
    expect(d.score).toBe(30);
    expect(d.checks.filter((c) => c.have < c.need).map((c) => c.name)).toEqual(["DSA", "Backend"]);
  });

  it("is deterministic for the same seed", () => {
    const weak = { skills: { dsa: 1 }, tenureMonths: 0 };
    expect(atsDecision(weak, jd, "p1:x")).toEqual(atsDecision(weak, jd, "p1:x"));
  });

  it("offers most qualified CVs but keyword-rejects a few", () => {
    const outcomes = Array.from({ length: 400 }, (_, i) => atsDecision(strong, jd, `seed-${i}`).outcome);
    const rejected = outcomes.filter((o) => o === "rejected").length / outcomes.length;
    expect(rejected).toBeGreaterThan(KEYWORD_REJECTION_CHANCE / 3);
    expect(rejected).toBeLessThan(KEYWORD_REJECTION_CHANCE * 2);
    const offered = Array.from({ length: 50 }, (_, i) => atsDecision(strong, jd, `seed-${i}`)).find(
      (d) => d.outcome === "offered",
    );
    expect(offered?.reason).toContain("employable");
  });

  it("never offers a CV that falls short", () => {
    for (let i = 0; i < 100; i++) {
      expect(atsDecision({ skills: { dsa: 4, backend: 2 }, tenureMonths: 11 }, jd, `s${i}`).outcome).toBe("rejected");
    }
  });
});

describe("decision timing", () => {
  it("decides a fixed number of game days after applying", () => {
    const applied = startOfGameMonth(2027, 5) + 1_000_000;
    const due = realToGame(atsDecidesAt(applied));
    expect(due.day).toBe(realToGame(applied).day + ATS_DELAY_GAME_DAYS);
    expect(offerExpiresAt(applied)).toBeGreaterThan(atsDecidesAt(applied));
  });
});

describe("jdGap", () => {
  const jd: Jd = {
    title: "t",
    skills: [{ skillId: "excel", minLevel: 2 }],
    minTenureMonths: 24,
  } as unknown as Jd;

  it("is 0 when the CV meets the JD", () => {
    expect(jdGap({ skills: { excel: 3 }, tenureMonths: 30 }, jd)).toBe(0);
  });

  it("counts skill levels short and a level for each year of tenure short", () => {
    expect(jdGap({ skills: { excel: 1 }, tenureMonths: 24 }, jd)).toBe(1);
    expect(jdGap({ skills: {}, tenureMonths: 0 }, jd)).toBe(4);
  });

  it("puts a one-level near miss ahead of a lead role 66 months away", () => {
    const lead = { ...jd, skills: [], minTenureMonths: 66 } as Jd;
    expect(jdGap({ skills: { excel: 1 }, tenureMonths: 0 }, { ...jd, minTenureMonths: 0 } as Jd)).toBeLessThan(
      jdGap({ skills: { excel: 1 }, tenureMonths: 0 }, lead),
    );
  });
});

describe("meetsJd", () => {
  it("needs every Skill and the Tenure", () => {
    expect(meetsJd(strong, jd)).toBe(true);
    expect(meetsJd({ skills: { dsa: 6, backend: 1 }, tenureMonths: 24 }, jd)).toBe(false);
    expect(meetsJd({ skills: { dsa: 6, backend: 3 }, tenureMonths: 11 }, jd)).toBe(false);
  });

  it("lets anyone meet a fresher JD with no Skills", () => {
    const open: Jd = { ...jd, level: "junior", skills: [], minTenureMonths: 0, fresher: true };
    expect(meetsJd({ skills: {}, tenureMonths: 0 }, open)).toBe(true);
    expect(atsDecision({ skills: {}, tenureMonths: 0 }, open, "a").score).toBe(100);
  });
});
