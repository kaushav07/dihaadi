import { describe, expect, it } from "vitest";
import { addGameMinutes, gameToReal } from "./clock";
import {
  DECAY_PER_GAME_HOUR,
  eat,
  energyMinutesBetween,
  energyPausedFrom,
  gameMinutesBetween,
  moodOf,
  NEEDS_START,
  needsAt,
  OFFLINE_AFTER_MS,
  OFFLINE_DECAY_GAME_MINUTES,
  resumeAfterOffline,
  workPenalty,
} from "./needs";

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

describe("needs while away", () => {
  const record = { bhookh: 80, energy: 80, at: T0 };

  it("keeps running down while the Player keeps being seen", () => {
    const now = T0 + 2 * 60_000;
    expect(resumeAfterOffline(record, T0 + 60_000, now)).toBe(record);
    expect(resumeAfterOffline(record, null, T0 + OFFLINE_AFTER_MS)).toBe(record);
  });

  it("counts only a nap's worth of time away", () => {
    const seen = addGameMinutes(T0, 60);
    const back = seen + 6 * 60 * 60_000; // six real hours later: days of World Clock time
    const resumed = resumeAfterOffline(record, seen, back);
    expect(resumed.at).toBe(back);
    expect(resumed).toMatchObject(needsAt(record, addGameMinutes(seen, OFFLINE_DECAY_GAME_MINUTES)));
    // Three game hours in all: one played, two away.
    expect(needsAt(resumed, back)).toEqual({ bhookh: 65, energy: 68 });
    expect(needsAt(record, back)).toEqual({ bhookh: 0, energy: 0 });
  });

  it("uses the record's own time when the Player was never seen after it", () => {
    const back = T0 + 60 * 60_000;
    const resumed = resumeAfterOffline(record, null, back);
    expect(resumed).toEqual({ ...needsAt(record, addGameMinutes(T0, OFFLINE_DECAY_GAME_MINUTES)), at: back });
  });

  it("counts a short absence in full, never more than the time away", () => {
    const seen = T0;
    const back = T0 + OFFLINE_AFTER_MS + 1; // just over three real minutes: under two game hours
    const resumed = resumeAfterOffline(record, seen, back);
    expect(resumed).toEqual({ ...needsAt(record, back), at: back });
  });

  it("goes on running down after coming back", () => {
    const back = T0 + 10 * 60 * 60_000;
    const resumed = resumeAfterOffline(record, T0, back);
    const later = needsAt(resumed, addGameMinutes(back, 60));
    expect(later.bhookh).toBe(resumed.bhookh - DECAY_PER_GAME_HOUR.bhookh);
  });
});

describe("energyPausedFrom", () => {
  const record = { bhookh: 60, energy: 50, at: T0 };
  const start = addGameMinutes(T0, 60);

  it("runs Energy down only up to the pause", () => {
    expect(energyPausedFrom(record, start)).toBe(needsAt(record, start).energy);
    expect(energyPausedFrom(record, start)).toBeGreaterThan(needsAt(record, addGameMinutes(start, 150)).energy);
  });

  it("keeps a value written after the pause began, and starts fresh without one", () => {
    expect(energyPausedFrom({ ...record, at: addGameMinutes(start, 30) }, start)).toBe(50);
    expect(energyPausedFrom(null, start)).toBe(NEEDS_START.energy);
  });
});
