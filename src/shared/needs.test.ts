import { describe, expect, it } from "vitest";
import { addGameMinutes, gameToReal } from "./clock";
import { eat, energyMinutesBetween, gameMinutesBetween, moodOf, NEEDS_START, needsAt, workPenalty } from "./needs";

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

  it("drains Energy by a mood factor, food at the same pace", () => {
    const record = { bhookh: 80, energy: 80, at: T0 };
    const later = addGameMinutes(T0, 600);
    const plain = needsAt(record, later);
    const happy = needsAt(record, later, 0.9);
    const low = needsAt(record, later, 1.1);
    expect(happy.bhookh).toBe(plain.bhookh);
    expect(happy.energy).toBeGreaterThan(plain.energy);
    expect(low.energy).toBeLessThan(plain.energy);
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

  it("runs Energy down faster in summer, and Bhookh at the same pace all year", () => {
    const may = gameToReal({ year: 2027, month: 5, day: 10, hour: 8, minute: 0 });
    const jan = gameToReal({ year: 2027, month: 1, day: 10, hour: 8, minute: 0 });
    const later = (t: number) => addGameMinutes(t, 300);
    expect(energyMinutesBetween(may, later(may))).toBeCloseTo(375, 0);
    expect(energyMinutesBetween(jan, later(jan))).toBeCloseTo(300, 0);
    const start = { bhookh: 80, energy: 80 };
    const summer = needsAt({ ...start, at: may }, later(may));
    const winter = needsAt({ ...start, at: jan }, later(jan));
    expect(summer.energy).toBeLessThan(winter.energy);
    expect(summer.bhookh).toBe(winter.bhookh);
  });

  it("switches from winter to spring pace mid-February", () => {
    const feb14 = gameToReal({ year: 2027, month: 2, day: 14, hour: 22, minute: 0 });
    expect(energyMinutesBetween(feb14, addGameMinutes(feb14, 240))).toBeCloseTo(240, 0);
  });
});
