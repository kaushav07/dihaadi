import { describe, expect, it } from "vitest";
import { skillName } from "./LifePanel";

describe("skillName", () => {
  it("uses the Skill's own name, so DSA is not shown as Dsa", () => {
    expect(skillName("dsa")).toBe("DSA");
    expect(skillName("code-review")).toBe("Code Review");
  });

  it("falls back to the id, title-cased, for a Skill it does not know", () => {
    expect(skillName("chai-making")).toBe("Chai making");
  });
});
