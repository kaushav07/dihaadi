import { describe, expect, it } from "vitest";
import { companySchema, levelIds } from "./companies";

const files = import.meta.glob("../../../data/companies/*.json", { eager: true, import: "default" });

const companies = Object.entries(files).map(([path, data]) => ({ path, company: companySchema.parse(data) }));

describe("data/companies", () => {
  it("has five Parody Companies", () => {
    expect(companies).toHaveLength(5);
  });

  it("has unique ids and names", () => {
    const ids = companies.map((c) => c.company.id);
    const names = companies.map((c) => c.company.name);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
  });

  it("has distinct Work Schedules", () => {
    const schedules = companies.map((c) => JSON.stringify(c.company.workSchedule));
    expect(new Set(schedules).size).toBe(schedules.length);
  });

  for (const { path, company } of companies) {
    describe(path, () => {
      it("is named after its id", () => {
        expect(path.endsWith(`/${company.id}.json`)).toBe(true);
      });

      it("has Levels from Intern to CEO in order", () => {
        expect(company.levels.map((l) => l.level)).toEqual([...levelIds]);
      });

      it("has valid salary bands that never go down the ladder", () => {
        let prev = company.levels[0];
        for (const level of company.levels) {
          expect(level.ctcMin, `${level.level} band`).toBeLessThanOrEqual(level.ctcMax);
          expect(level.ctcMin, `${level.level} min`).toBeGreaterThanOrEqual(prev?.ctcMin ?? 0);
          expect(level.ctcMax, `${level.level} max`).toBeGreaterThanOrEqual(prev?.ctcMax ?? 0);
          prev = level;
        }
      });

      it("has shifts with distinct start and end", () => {
        for (const shift of company.workSchedule.shifts) expect(shift.start).not.toBe(shift.end);
      });
    });
  }
});
