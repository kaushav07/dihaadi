import { describe, expect, it } from "vitest";
import { collegeTiers, degrees } from "./backgrounds";
import { meetsJd } from "./jobs/ats";
import { type JobPosting, postingsInMonth } from "./jobs/postings";
import {
  atInstitute,
  COURSES,
  canStillLearn,
  courseById,
  instituteOpen,
  SELF_STUDY,
  SELF_STUDY_SKILLS,
  studiedLevel,
} from "./learning";
import { startLife } from "./life";
import { ncrMap } from "./map";
import { skills } from "./skills";

describe("courses", () => {
  it("teach real Skills, at Laxmi Nagar coaching prices", () => {
    const ids = new Set(skills.map((s) => s.id));
    for (const c of COURSES) {
      expect(ids.has(c.skillId), c.id).toBe(true);
      expect(c.fee).toBeGreaterThanOrEqual(500);
      expect(c.fee).toBeLessThanOrEqual(5000);
      expect(c.hours).toBeGreaterThan(0);
      expect(c.gain).toBeGreaterThan(SELF_STUDY.gain);
      expect(c.upTo).toBeGreaterThan(SELF_STUDY.upTo);
      expect(courseById(c.id)).toBe(c);
    }
    expect(new Set(COURSES.map((c) => c.id)).size).toBe(COURSES.length);
    expect(courseById("nope")).toBeNull();
    for (const id of ["dsa", "backend", "testing", "documentation", "communication"]) {
      expect(SELF_STUDY_SKILLS).toContain(id);
    }
  });
});

describe("studiedLevel", () => {
  it("adds the gain up to the cap, and never lowers a Skill", () => {
    expect(studiedLevel(1, "dsa", 1, 4)).toBe(2);
    expect(studiedLevel(3.6, "dsa", 1, 4)).toBe(4);
    expect(studiedLevel(5, "dsa", 1, 4)).toBe(5);
    expect(studiedLevel(0, "testing", 0.25, 3)).toBe(0.25);
  });

  it("says when a Skill is past what studying teaches", () => {
    expect(canStillLearn(3.9, "dsa", 4)).toBe(true);
    expect(canStillLearn(4, "dsa", 4)).toBe(false);
    expect(canStillLearn(3, "dsa", SELF_STUDY.upTo)).toBe(false);
  });
});

describe("the institute", () => {
  it("is in Laxmi Nagar, on the map", () => {
    expect(ncrMap.areas.some((a) => a.id === "laxmi-nagar")).toBe(true);
    expect(ncrMap.stations.some((s) => s.id === "laxmi-nagar")).toBe(true);
    expect(atInstitute({ kind: "station", id: "laxmi-nagar" }, "noida-sector-62")).toBe(true);
    expect(atInstitute({ kind: "home" }, "laxmi-nagar")).toBe(true);
    expect(atInstitute({ kind: "home" }, "dwarka")).toBe(false);
    expect(atInstitute({ kind: "station", id: "rajiv-chowk" }, "laxmi-nagar")).toBe(false);
  });

  it("runs batches in the day", () => {
    expect(instituteOpen(7.5)).toBe(false);
    expect(instituteOpen(8)).toBe(true);
    expect(instituteOpen(20.9)).toBe(true);
    expect(instituteOpen(21)).toBe(false);
  });
});

/**
 * The hiring simulation from the core QA: a new Player of every Background must find a Posting
 * their CV meets in their first game month, and better ones after a few courses.
 */
describe("a new Player's first months", () => {
  const firstMonth = { year: 2027, month: 1 };
  const area = ncrMap.areas.find((a) => a.id === "laxmi-nagar");
  if (!area) throw new Error("Laxmi Nagar is missing");

  const reachable = (cvSkills: Record<string, number>, postings: JobPosting[]) =>
    postings.filter((p) => meetsJd({ skills: cvSkills, tenureMonths: 0 }, p.jd));
  const best = (list: JobPosting[]) => Math.max(0, ...list.map((p) => p.jd.ctc));

  /** Up to `n` courses, aimed at the best-paid Posting a few courses can reach. */
  function takeCourses(start: Record<string, number>, postings: JobPosting[], n: number) {
    let levels = { ...start };
    const plans = postings
      .map((p) => {
        const plan: string[] = [];
        let next = { ...start };
        for (const need of p.jd.skills) {
          const course = COURSES.find((c) => c.skillId === need.skillId);
          while ((next[need.skillId] ?? 0) < need.minLevel && course && plan.length <= n) {
            const before = next[need.skillId] ?? 0;
            next = { ...next, [need.skillId]: studiedLevel(before, need.skillId, course.gain, course.upTo) };
            if (next[need.skillId] === before) break;
            plan.push(course.id);
          }
        }
        return { posting: p, plan, next, ok: meetsJd({ skills: next, tenureMonths: 0 }, p.jd) };
      })
      .filter((x) => x.ok && x.plan.length > 0 && x.plan.length <= n)
      .sort((a, b) => b.posting.jd.ctc - a.posting.jd.ctc);
    if (plans[0]) levels = plans[0].next;
    return { levels, courses: plans[0]?.plan ?? [] };
  }

  for (const degree of degrees) {
    for (const tier of collegeTiers) {
      it(`${degree.name}, ${tier.name}: hireable in month 1, more and better after three courses`, () => {
        const life = startLife({ degree, collegeTier: tier }, area, new Date(0));
        const postings = postingsInMonth(firstMonth);
        const now = reachable(life.skills, postings);
        expect(now.length, "Postings met in month 1").toBeGreaterThan(0);

        const { levels, courses } = takeCourses(life.skills, postings, 3);
        const later = reachable(levels, postings);
        expect(courses.length, "a course plan").toBeGreaterThan(0);
        expect(later.length).toBeGreaterThan(now.length);
        // Better pay, unless the Background already starts at the top of fresher pay.
        if (best(now) < 400_000) expect(best(later)).toBeGreaterThan(best(now));
        else expect(best(later)).toBeGreaterThanOrEqual(best(now));
        // The fees for those courses are within reach of a fresher's savings plus a month of support pay.
        const fees = courses.reduce((sum, id) => sum + (courseById(id)?.fee ?? 0), 0);
        expect(fees).toBeLessThanOrEqual(life.bankBalance + 20_000);
      });
    }
  }

  // A Player can start in any month, and Level Postings change each month, so the fresher openings
  // (open every month) must be enough on their own for every Background.
  it("lets every Background meet a fresher opening whatever month they start in", () => {
    for (let m = 0; m < 24; m++) {
      const month = { year: 2027 + Math.floor(m / 12), month: (m % 12) + 1 };
      const freshers = postingsInMonth(month).filter((p) => p.jd.fresher);
      for (const degree of degrees) {
        for (const tier of collegeTiers) {
          const life = startLife({ degree, collegeTier: tier }, area, new Date(0));
          expect(
            reachable(life.skills, freshers).length,
            `${degree.id} ${tier.id} in ${month.year}-${month.month}`,
          ).toBeGreaterThan(0);
        }
      }
    }
  });

  it("gives a Tier-1 B.Tech better trainee offers than a Tier-3 one", () => {
    const btech = degrees.find((d) => d.id === "btech-cse");
    const [t1, , t3] = collegeTiers;
    if (!btech || !t1 || !t3) throw new Error("backgrounds missing");
    const postings = postingsInMonth(firstMonth).filter((p) => p.jd.fresher);
    const top = reachable(startLife({ degree: btech, collegeTier: t1 }, area, new Date(0)).skills, postings);
    const low = reachable(startLife({ degree: btech, collegeTier: t3 }, area, new Date(0)).skills, postings);
    expect(best(top)).toBeGreaterThan(best(low));
    expect(best(top)).toBeGreaterThanOrEqual(400_000);
  });
});
