import { describe, expect, it } from "vitest";
import { gameToReal } from "./clock";
import { computeTenure, DEFAULT_HEADLINE, defaultHeadline } from "./linkedout";

const at = (year: number, month: number, day: number) => gameToReal({ year, month, day, hour: 9, minute: 0 });

describe("computeTenure", () => {
  it("calls a Player with no Jobs a Fresher", () => {
    expect(computeTenure([], at(2027, 5, 1))).toEqual({ totalDays: 0, months: 0, label: "Fresher", byCompany: {} });
  });

  it("counts a current Job up to now on the World Clock", () => {
    const t = computeTenure([{ companyId: "infosus", startedAt: at(2027, 1, 1), endedAt: null }], at(2027, 1, 11));
    expect(t).toMatchObject({ totalDays: 10, months: 0, label: "10 days" });
  });

  it("sums past Jobs and the current one, per Company", () => {
    const t = computeTenure(
      [
        { companyId: "infosus", startedAt: at(2027, 1, 1), endedAt: at(2028, 1, 1) },
        { companyId: "toggle", startedAt: at(2028, 1, 1), endedAt: null },
      ],
      at(2028, 3, 1),
    );
    expect(t.byCompany).toEqual({ infosus: 365, toggle: 60 });
    expect(t.totalDays).toBe(425);
    expect(t.months).toBe(13);
    expect(t.label).toBe("1 yr 1 mo");
  });
});

describe("defaultHeadline", () => {
  it("says Fresher without a Job and the Job's title with one", () => {
    expect(defaultHeadline(null)).toBe(DEFAULT_HEADLINE);
    expect(defaultHeadline({ title: "Audit Analyst Trainee", companyName: "Delight" })).toBe(
      "Audit Analyst Trainee @ Delight",
    );
  });
});
