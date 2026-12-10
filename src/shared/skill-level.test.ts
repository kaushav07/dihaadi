import { describe, expect, it } from "vitest";
import { displayLevel, formatLevel, levelProgress } from "./skill-level";

describe("skill level display", () => {
  it("rounds a fractional level down", () => {
    expect(displayLevel(3.99)).toBe(3);
    expect(displayLevel(0.2)).toBe(0);
    expect(displayLevel(4)).toBe(4);
  });

  it("shows progress towards the next level", () => {
    expect(levelProgress(3.45)).toBe(45);
    expect(levelProgress(2)).toBe(0);
    expect(levelProgress(1.999)).toBe(99);
  });

  it("formats whole and part levels", () => {
    expect(formatLevel(5)).toBe("5");
    expect(formatLevel(2.3)).toBe("2 (30%)");
  });
});
