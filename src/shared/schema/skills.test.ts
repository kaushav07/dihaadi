import { describe, expect, it } from "vitest";
import { skillSchema } from "./skills";

const files = import.meta.glob("../../../data/skills/*.json", { eager: true, import: "default" });

const skills = Object.values(files).map((f) => skillSchema.parse(f));

describe("data/skills", () => {
  it("has skills", () => {
    expect(Object.keys(files).length).toBeGreaterThan(0);
  });

  for (const [path, data] of Object.entries(files)) {
    it(`${path} is valid and named after its id`, () => {
      const skill = skillSchema.parse(data);
      expect(path.endsWith(`/${skill.id}.json`)).toBe(true);
    });
  }

  it("has unique ids", () => {
    const ids = skills.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
