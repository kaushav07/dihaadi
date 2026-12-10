import { describe, expect, it } from "vitest";
import { companies } from "../companies";
import { roles } from "../roles";
import { skills } from "../skills";
import { findPosting, HIRING_ROLE_ID, POSTING_LEVELS, POSTINGS_PER_COMPANY, postingsInMonth } from "./postings";

const march = { year: 2027, month: 3 };

describe("Job Posting generation", () => {
  it("is deterministic for a Company and game month", () => {
    expect(postingsInMonth(march)).toEqual(postingsInMonth(march));
  });

  it("changes from one game month to the next", () => {
    const april = postingsInMonth({ year: 2027, month: 4 });
    expect(april.map((p) => p.jd)).not.toEqual(postingsInMonth(march).map((p) => p.jd));
    expect(april.every((p) => p.month === "2027-04")).toBe(true);
  });

  it("opens the same number of Postings at every Company", () => {
    const postings = postingsInMonth(march);
    expect(postings).toHaveLength(companies.length * POSTINGS_PER_COMPANY);
    expect(new Set(postings.map((p) => p.id)).size).toBe(postings.length);
  });

  it("writes JDs inside the Company's band and the Role's Skills", () => {
    const role = roles.find((r) => r.id === HIRING_ROLE_ID);
    const roleSkills = new Set(role?.skills.map((s) => s.skillId));
    for (let month = 1; month <= 12; month++) {
      for (const posting of postingsInMonth({ year: 2028, month })) {
        const company = companies.find((c) => c.id === posting.companyId);
        const band = company?.levels.find((l) => l.level === posting.jd.level);
        expect(band, posting.id).toBeDefined();
        expect(posting.jd.ctc).toBeGreaterThanOrEqual(band?.ctcMin ?? Number.NaN);
        expect(posting.jd.ctc).toBeLessThanOrEqual(band?.ctcMax ?? Number.NaN);
        expect(posting.jd.title).toBe(band?.title);
        expect(POSTING_LEVELS).toContain(posting.jd.level);
        expect(posting.jd.skills.length).toBeGreaterThan(0);
        const ids = posting.jd.skills.map((s) => s.skillId);
        expect(new Set(ids).size).toBe(ids.length);
        for (const s of posting.jd.skills) {
          expect(roleSkills.has(s.skillId)).toBe(true);
          const max = skills.find((k) => k.id === s.skillId)?.maxLevel ?? 0;
          expect(s.minLevel).toBeGreaterThanOrEqual(1);
          expect(s.minLevel).toBeLessThanOrEqual(max);
        }
        if (posting.jd.level === "intern" || posting.jd.level === "junior") expect(posting.jd.minTenureMonths).toBe(0);
        else expect(posting.jd.minTenureMonths).toBeGreaterThan(0);
      }
    }
  });

  it("finds a Posting again from its id", () => {
    const posting = postingsInMonth(march)[5];
    expect(posting && findPosting(posting.id)).toEqual(posting);
    expect(findPosting("infosus.2027-03.99")).toBeNull();
    expect(findPosting("nobody.2027-03.0")).toBeNull();
    expect(findPosting("infosus.2027-3.0")).toBeNull();
    expect(findPosting("infosus.2027-03.0.1")).toBeNull();
    expect(findPosting("garbage")).toBeNull();
  });
});
