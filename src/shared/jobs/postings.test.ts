import { describe, expect, it } from "vitest";
import { companies } from "../companies";
import { roles } from "../roles";
import { skills } from "../skills";
import {
  FRESHER_TRACK_ROLE,
  findPosting,
  HIRING_ROLE_ID,
  POSTING_LEVELS,
  POSTINGS_PER_COMPANY,
  postingsInMonth,
} from "./postings";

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
    const freshers = companies.reduce((n, c) => n + c.freshers.length, 0);
    expect(postings).toHaveLength(companies.length * POSTINGS_PER_COMPANY + freshers);
    for (const company of companies) {
      const own = postings.filter((p) => p.companyId === company.id);
      expect(own.filter((p) => !p.jd.fresher)).toHaveLength(POSTINGS_PER_COMPANY);
    }
    expect(new Set(postings.map((p) => p.id)).size).toBe(postings.length);
  });

  it("writes JDs inside the Company's band and the Role's Skills", () => {
    const role = roles.find((r) => r.id === HIRING_ROLE_ID);
    const roleSkills = new Set(role?.skills.map((s) => s.skillId));
    for (let month = 1; month <= 12; month++) {
      for (const posting of postingsInMonth({ year: 2028, month }).filter((p) => !p.jd.fresher)) {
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

  it("opens every Company's fresher openings every month, at fresher pay and with few Skills", () => {
    const role = roles.find((r) => r.id === HIRING_ROLE_ID);
    const roleSkills = new Set(role?.skills.map((s) => s.skillId));
    for (let month = 1; month <= 12; month++) {
      const freshers = postingsInMonth({ year: 2028, month }).filter((p) => p.jd.fresher);
      expect(freshers).toHaveLength(companies.reduce((n, c) => n + c.freshers.length, 0));
      for (const posting of freshers) {
        const opening = companies
          .find((c) => c.id === posting.companyId)
          ?.freshers.find((f) => f.title === posting.jd.title);
        expect(opening, posting.id).toBeDefined();
        expect(posting.jd.level).toBe("junior");
        expect(posting.jd.minTenureMonths).toBe(0);
        expect(posting.jd.ctc).toBeGreaterThanOrEqual(opening?.ctcMin ?? Number.NaN);
        expect(posting.jd.ctc).toBeLessThanOrEqual(opening?.ctcMax ?? Number.NaN);
        expect(posting.jd.skills.length).toBeLessThanOrEqual(2);
        for (const s of posting.jd.skills) {
          expect(roleSkills.has(s.skillId)).toBe(true);
          expect(s.minLevel).toBeLessThanOrEqual(5);
        }
      }
    }
  });

  it("hires support, QA and data entry freshers into their own Roles, trainees as engineers", () => {
    const roleIds = new Set(roles.map((r) => r.id));
    for (const id of Object.values(FRESHER_TRACK_ROLE)) expect(roleIds, id).toContain(id);
    for (const c of companies) for (const f of c.freshers) if (f.roleId) expect(roleIds, f.id).toContain(f.roleId);
    for (const posting of postingsInMonth(march).filter((p) => p.jd.fresher)) {
      const opening = companies
        .find((c) => c.id === posting.companyId)
        ?.freshers.find((f) => f.title === posting.jd.title);
      expect(posting.jd.roleId, posting.jd.title).toBe(
        opening?.roleId ?? FRESHER_TRACK_ROLE[opening?.track ?? "trainee"],
      );
    }
    const byTitle = (t: string) => postingsInMonth(march).find((p) => p.jd.title.startsWith(t))?.jd.roleId;
    expect(byTitle("Technical Support Associate")).toBe("bpo-support");
    expect(byTitle("Junior QA Tester")).toBe("qa-tester");
    expect(byTitle("Audit Analyst Trainee")).toBe("audit-analyst");
    expect(byTitle("Data Entry Operator")).toBe("data-entry");
    expect(byTitle("Systems Engineer Trainee")).toBe(HIRING_ROLE_ID);
  });

  it("has fresher openings anyone can apply to, at BPO and trainee pay", () => {
    const freshers = postingsInMonth(march).filter((p) => p.jd.fresher);
    const open = freshers.filter((p) => p.jd.skills.length === 0);
    expect(open.length).toBeGreaterThanOrEqual(3);
    for (const p of open) expect(p.jd.ctc).toBeLessThanOrEqual(320_000);
    const trainee = Math.max(...freshers.map((p) => p.jd.ctc));
    expect(trainee).toBeGreaterThanOrEqual(400_000);
    expect(trainee).toBeLessThanOrEqual(450_000);
  });

  it("keeps the Level Postings it opened before fresher openings existed", () => {
    // Fresher openings use their own seed and the ids after the Level Postings.
    const infosus = postingsInMonth(march).filter((p) => p.companyId === "infosus");
    expect(infosus.slice(0, POSTINGS_PER_COMPANY).every((p) => !p.jd.fresher)).toBe(true);
    expect(infosus.slice(POSTINGS_PER_COMPANY).every((p) => p.jd.fresher)).toBe(true);
    const fresher = infosus[POSTINGS_PER_COMPANY];
    expect(fresher && findPosting(fresher.id)).toEqual(fresher);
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
