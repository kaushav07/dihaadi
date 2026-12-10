import { describe, expect, it } from "vitest";
import { collegeTiers, degrees } from "../backgrounds";
import { MAX_START_SKILL_LEVEL } from "./backgrounds";
import { skillSchema } from "./skills";

const skillFiles = import.meta.glob("../../../data/skills/*.json", { eager: true, import: "default" });
const skills = Object.values(skillFiles).map((f) => skillSchema.parse(f));

function duplicates(values: string[]): string[] {
  return values.filter((value, index) => values.indexOf(value) !== index);
}

describe("data/backgrounds", () => {
  it("has degrees and college tiers", () => {
    expect(degrees.length).toBeGreaterThan(0);
    expect(collegeTiers.length).toBeGreaterThan(0);
  });

  it("has unique ids", () => {
    expect(duplicates(degrees.map((d) => d.id))).toEqual([]);
    expect(duplicates(collegeTiers.map((t) => t.id))).toEqual([]);
  });

  it.each(degrees.map((d) => [d.id, d] as const))("degree %s only starts existing Skills", (_, degree) => {
    const ids = new Set(skills.map((s) => s.id));
    for (const skillId of Object.keys(degree.skills)) expect(ids.has(skillId), skillId).toBe(true);
  });

  it("keeps every starting level within every Skill's max level", () => {
    const bestBonus = Math.max(...collegeTiers.map((t) => t.skillBonus));
    const best = Math.max(...degrees.flatMap((d) => Object.values(d.skills))) + bestBonus;
    expect(best).toBeLessThanOrEqual(MAX_START_SKILL_LEVEL);
    for (const skill of skills) expect(skill.maxLevel).toBeGreaterThanOrEqual(MAX_START_SKILL_LEVEL);
  });
});
