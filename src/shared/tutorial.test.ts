import { describe, expect, it } from "vitest";
import {
  currentStep,
  HINTS,
  normalizeTutorial,
  passStep,
  skipTutorial,
  TUTORIAL_DONE,
  TUTORIAL_START,
  TUTORIAL_STEPS,
} from "./tutorial";

describe("first-day tutorial", () => {
  it("walks the steps in order and ends done", () => {
    let t = TUTORIAL_START;
    for (const step of TUTORIAL_STEPS) {
      expect(currentStep(t)).toBe(step);
      t = passStep(t, step);
    }
    expect(t).toEqual({ step: TUTORIAL_STEPS.length, done: true, skipped: false });
    expect(currentStep(t)).toBeNull();
  });

  it("ignores a step that is not the one showing", () => {
    const t = passStep(TUTORIAL_START, "welcome");
    expect(passStep(t, "welcome")).toBe(t);
    expect(passStep(t, "eat")).toBe(t);
  });

  it("skips to done and remembers it was skipped", () => {
    expect(skipTutorial(TUTORIAL_START)).toEqual({ step: TUTORIAL_STEPS.length, done: true, skipped: true });
    expect(skipTutorial(TUTORIAL_DONE)).toBe(TUTORIAL_DONE);
  });

  it("treats a missing or broken value as done, so older Lives never see it", () => {
    expect(normalizeTutorial(undefined)).toEqual(TUTORIAL_DONE);
    expect(normalizeTutorial(null)).toEqual(TUTORIAL_DONE);
    expect(normalizeTutorial({ step: 99 } as never)).toEqual(TUTORIAL_DONE);
    expect(normalizeTutorial({ step: 2.7, done: false, skipped: false })).toEqual({
      step: 2,
      done: false,
      skipped: false,
    });
  });

  it("has a short hint for every step", () => {
    for (const step of TUTORIAL_STEPS) {
      expect(HINTS[step].text.length).toBeGreaterThan(10);
      expect(HINTS[step].text.length).toBeLessThanOrEqual(90);
    }
  });
});
