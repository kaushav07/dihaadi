import { describe, expect, it } from "vitest";
import { addGameMinutes } from "./clock";
import { eat, gameMinutesBetween, moodOf, NEEDS_START, needsAt, workPenalty } from "./needs";

const T0 = Date.UTC(2027, 2, 4, 6);

describe("needs", () => {
  it("counts World Clock minutes between instants", () => {
    expect(gameMinutesBetween(T0, addGameMinutes(T0, 90))).toBeCloseTo(90, 1);
    expect(gameMinutesBetween(T0, T0 - 5)).toBe(0);
    // Across a month boundary too.
    const late = Date.UTC(2027, 2, 4, 23, 50);
    expect(gameMinutesBetween(late, addGameMinutes(late, 2000))).toBeCloseTo(2000, 0);
  });

  it("starts fresh and runs down with the clock", () => {
    expect(needsAt(null, T0)).toEqual(NEEDS_START);
    const later = needsAt({ bhookh: 80, energy: 80, at: T0 }, addGameMinutes(T0, 120));
    expect(later).toEqual({ bhookh: 70, energy: 72 });
    expect(needsAt({ bhookh: 10, energy: 10, at: T0 }, addGameMinutes(T0, 60 * 48))).toEqual({ bhookh: 0, energy: 0 });
  });

  it("fills up when eating, within 0-100", () => {
    expect(eat({ bhookh: 90, energy: 5 }, { bhookh: 30, energy: -10 })).toEqual({ bhookh: 100, energy: 0 });
  });

  it("is gentle when low", () => {
    expect(moodOf({ bhookh: 50, energy: 50 })).toBe("ok");
    expect(moodOf({ bhookh: 10, energy: 50 })).toBe("hungry");
    expect(moodOf({ bhookh: 10, energy: 10 })).toBe("both");
    expect(workPenalty({ bhookh: 10, energy: 10 })).toBeLessThanOrEqual(10);
    expect(workPenalty({ bhookh: 60, energy: 60 })).toBe(0);
  });
});
