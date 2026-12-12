import { describe, expect, it } from "vitest";
import { approaches } from "../work/approaches";
import { roleSchema } from "./roles";
import { skillSchema } from "./skills";

const roleFiles = import.meta.glob("../../../data/roles/*.json", { eager: true, import: "default" });
const skillFiles = import.meta.glob("../../../data/skills/*.json", { eager: true, import: "default" });

const approachIds = new Set(approaches.map((a) => a.id));
const skillIds = new Set(Object.values(skillFiles).map((f) => skillSchema.parse(f).id));

describe("data/roles", () => {
  it("has roles", () => {
    expect(Object.keys(roleFiles).length).toBeGreaterThan(0);
  });

  const roles = Object.entries(roleFiles).map(([path, data]) => ({ path, role: roleSchema.parse(data) }));

  it("has unique role ids", () => {
    const ids = roles.map((r) => r.role.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const { path, role } of roles) {
    describe(path, () => {
      it("is named after its id", () => {
        expect(path.endsWith(`/${role.id}.json`)).toBe(true);
      });

      it("references only existing skills", () => {
        for (const { skillId } of role.skills) expect(skillIds, skillId).toContain(skillId);
      });

      it("lists each skill once", () => {
        const ids = role.skills.map((s) => s.skillId);
        expect(new Set(ids).size).toBe(ids.length);
      });

      it("has unique work item ids", () => {
        const ids = role.workItems.map((w) => w.id);
        expect(new Set(ids).size).toBe(ids.length);
      });

      it("words only Approaches that exist", () => {
        for (const id of Object.keys(role.approachText ?? {})) expect(approachIds, id).toContain(id);
      });

      it("has work items that use existing skills the role cares about", () => {
        const roleSkills = new Set(role.skills.map((s) => s.skillId));
        for (const item of role.workItems) {
          for (const id of item.skills) {
            expect(skillIds, `${item.id}: ${id}`).toContain(id);
            expect(roleSkills, `${item.id}: ${id}`).toContain(id);
          }
        }
      });
    });
  }

  it("software-engineer has 15 to 25 work items across all urgencies", () => {
    const se = roles.find((r) => r.role.id === "software-engineer")?.role;
    expect(se?.workItems.length).toBeGreaterThanOrEqual(15);
    expect(se?.workItems.length).toBeLessThanOrEqual(25);
    expect(new Set(se?.workItems.map((w) => w.urgency))).toEqual(new Set(["low", "medium", "high", "critical"]));
  });

  for (const id of ["bpo-support", "qa-tester", "data-entry", "audit-analyst"]) {
    it(`${id} has light work items and words every Approach`, () => {
      const role = roles.find((r) => r.role.id === id)?.role;
      expect(role?.workItems.length).toBeGreaterThanOrEqual(6);
      for (const item of role?.workItems ?? []) expect(item.effort).toBeLessThanOrEqual(4);
      expect(Object.keys(role?.approachText ?? {}).sort()).toEqual(approaches.map((a) => a.id).sort());
    });
  }
});
