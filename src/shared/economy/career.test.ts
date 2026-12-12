import { describe, expect, it } from "vitest";
import { companies } from "../companies";
import {
  applyLevel,
  appraisalScore,
  appraise,
  BOSS_EVENTS,
  bossEventFor,
  interviewQuestions,
  nextRung,
  offerCtc,
  openingsFor,
  QUESTIONS,
  QUIZ_LENGTH,
  ratingFor,
  rungName,
  scoreInterview,
  switchHike,
} from "./career";

const infosus = companies.find((c) => c.id === "infosus");
if (!infosus) throw new Error("infosus missing");

const good = { paidDays: 240, unpaidDays: 0, qualities: [92, 95, 88], goodwill: 1 };
const poor = { paidDays: 150, unpaidDays: 60, qualities: [30, 40], goodwill: -2 };

describe("ladder", () => {
  it("goes Intern → Associate → Senior → Team Lead → Manager", () => {
    expect(nextRung("intern")).toBe("junior");
    expect(nextRung("junior")).toBe("senior");
    expect(nextRung("mid")).toBe("senior");
    expect(nextRung("senior")).toBe("lead");
    expect(nextRung("lead")).toBe("manager");
    expect(nextRung("manager")).toBeNull();
    expect(rungName("lead")).toBe("Team Lead");
  });
});

describe("appraisal", () => {
  it("rates attendance and work", () => {
    expect(ratingFor(appraisalScore(good))).toBe(5);
    expect(ratingFor(appraisalScore(poor))).toBeLessThanOrEqual(2);
    expect(appraisalScore({ paidDays: 0, unpaidDays: 0, qualities: [], goodwill: 0 })).toBeGreaterThan(50);
  });

  it("a 5 after a year at the level promotes, inside the new band", () => {
    const a = appraise({ level: "junior", ctc: 400_000, title: "Systems Engineer" }, infosus, good, 12);
    expect(a.rating).toBe(5);
    expect(a.promotedTo).toBe("senior");
    expect(a.newCtc).toBeGreaterThanOrEqual(1_100_000);
    expect(a.title).toBe("Senior Technology Analyst");
  });

  it("a 5 too early is just a raise", () => {
    const a = appraise({ level: "junior", ctc: 400_000, title: "Systems Engineer" }, infosus, good, 6);
    expect(a.promotedTo).toBeNull();
    expect(a.newCtc).toBe(460_000);
  });

  it("a PIP gets nothing", () => {
    const a = appraise({ level: "junior", ctc: 400_000, title: "x" }, infosus, poor, 30);
    expect(a.newCtc).toBeLessThanOrEqual(416_000);
    expect(a.promotedTo).toBeNull();
  });

  it("interns with a 3+ get a PPO to Associate", () => {
    const a = appraise({ level: "intern", ctc: 30_000, title: "Trainee" }, infosus, good, 4);
    expect(a.promotedTo).toBe("junior");
    expect(a.newCtc).toBeGreaterThanOrEqual(350_000);
  });
});

describe("boss events", () => {
  it("come some months, deterministically", () => {
    let n = 0;
    for (let m = 1; m <= 12; m++) if (bossEventFor("p1", `2027-${String(m).padStart(2, "0")}`)) n++;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(12);
    expect(bossEventFor("p1", "2027-05")).toEqual(bossEventFor("p1", "2027-05"));
  });

  it("every event has a softer and a harder choice", () => {
    for (const e of BOSS_EVENTS) {
      expect(e.choices.length).toBe(3);
      expect(Math.max(...e.choices.map((c) => c.mood))).toBeGreaterThan(0);
    }
  });
});

describe("KaamDhanda", () => {
  it("lists four openings from other companies", () => {
    const list = openingsFor("2027-04", companies, { companyId: "infosus", level: "junior" });
    expect(list).toHaveLength(4);
    expect(list.every((o) => o.companyId !== "infosus")).toBe(true);
    expect(openingsFor("2027-04", companies, null)).toEqual(openingsFor("2027-04", companies, null));
    expect(applyLevel(null)).toBe("junior");
  });

  it("adds an MBA-track opening after a good CAT, a rung up and better paid", () => {
    const plain = openingsFor("2027-04", companies, { companyId: "infosus", level: "junior" });
    const mba = openingsFor("2027-04", companies, { companyId: "infosus", level: "junior" }, "mba");
    const top = openingsFor("2027-04", companies, { companyId: "infosus", level: "junior" }, "top");
    expect(mba).toHaveLength(5);
    expect(mba.slice(0, 4)).toEqual(plain);
    const extra = mba[4];
    expect(extra?.title).toContain("MBA track");
    expect(extra?.stretch).toBe(false);
    expect(extra?.level).not.toBe("junior");
    expect(extra?.companyId).not.toBe("infosus");
    expect(top[4]?.ctcMin ?? 0).toBeGreaterThan(extra?.ctcMin ?? 0);
  });

  it("interviews are 5 fixed questions and the score sets the hike", () => {
    const qs = interviewQuestions("p1", "2027-04.toggle.0");
    expect(qs).toHaveLength(QUIZ_LENGTH);
    expect(
      scoreInterview(
        qs,
        qs.map((q) => q.answer),
      ),
    ).toBe(5);
    expect(switchHike(5, false)).toBe(0.35);
    expect(switchHike(3, false)).toBe(0.15);
    expect(switchHike(3, true)).toBeNull();
    expect(switchHike(2, false)).toBeNull();
  });

  it("shuffles each question's options, keeping the right answer right and the order fixed", () => {
    const places = new Set<number>();
    for (let n = 0; n < 20; n++) {
      const qs = interviewQuestions(`p${n}`, "2027-04.toggle.0");
      expect(interviewQuestions(`p${n}`, "2027-04.toggle.0")).toEqual(qs);
      for (const q of qs) {
        const original = QUESTIONS.find((o) => o.id === q.id);
        expect(q.options[q.answer]).toBe(original?.options[original.answer]);
        places.add(q.answer);
      }
    }
    expect(places).toEqual(new Set([0, 1, 2]));
  });

  it("offers stay in the band and never below current pay", () => {
    const [o] = openingsFor("2027-04", companies, { companyId: "infosus", level: "junior" });
    if (!o) throw new Error("no opening");
    const offer = offerCtc(o, 500_000, 0.25);
    expect(offer).toBeGreaterThanOrEqual(500_000);
    expect(offer).toBeLessThanOrEqual(Math.max(o.ctcMax, 500_000));
  });
});
