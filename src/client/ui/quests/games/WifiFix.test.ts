import { describe, expect, it } from "vitest";
import { PATTERN_PAUSE_MS, PATTERN_STEP_MS, patternFrame } from "./WifiFix";

describe("patternFrame", () => {
  it("holds the lights dark for a beat before the pattern starts", () => {
    expect(PATTERN_PAUSE_MS).toBeGreaterThanOrEqual(500);
    expect(patternFrame(0, 3)).toBe("wait");
    expect(patternFrame(PATTERN_PAUSE_MS - 1, 3)).toBe("wait");
  });

  it("then lights each step, with a dark gap between, and hands over to the Player", () => {
    const at = (n: number) => PATTERN_PAUSE_MS + n * PATTERN_STEP_MS;
    expect(patternFrame(at(0), 2)).toBe(0);
    expect(patternFrame(at(1), 2)).toBe(1);
    expect(patternFrame(at(3), 2)).toBe(3);
    expect(patternFrame(at(4), 2)).toBe("done");
  });
});
