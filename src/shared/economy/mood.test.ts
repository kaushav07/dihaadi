import { describe, expect, it } from "vitest";
import { MOOD_REST, moodAt } from "./family";
import { joinEvent, moodBadge, moodEnergyFactor, moodWorkFactor, withMood } from "./mood";

describe("mood effects", () => {
  it("nudges work by 5% either way, and not at all in between", () => {
    expect(moodWorkFactor(MOOD_REST)).toBe(1);
    expect(moodWorkFactor(85)).toBe(1.05);
    expect(moodWorkFactor(30)).toBe(0.95);
    expect(withMood(80, 90)).toBe(84);
    expect(withMood(80, 20)).toBe(76);
    expect(withMood(99, 90)).toBe(100);
  });

  it("badges only a mood worth showing", () => {
    expect(moodBadge(60)).toBeNull();
    expect(moodBadge(82)?.label).toBe("Mast");
    expect(moodBadge(30)?.label).toBe("Udaas");
  });
});

describe("joining a street event", () => {
  const now = Date.UTC(2027, 1, 1);

  it("a baraat dance makes a resting mood Mast, once a game day", () => {
    const first = joinEvent(null, {}, "baraat", "2027-2-1", now);
    expect(first && moodAt(first.mood, now)).toBe(80);
    expect(moodBadge(moodAt(first?.mood ?? null, now))?.label).toBe("Mast");
    expect(joinEvent(first?.mood ?? null, first?.log ?? {}, "baraat", "2027-2-1", now)).toBeNull();
    expect(joinEvent(first?.mood ?? null, first?.log ?? {}, "baraat", "2027-2-2", now)).not.toBeNull();
  });

  it("does nothing for events that are not fun to join", () => {
    expect(joinEvent(null, {}, "dharna", "2027-2-1", now)).toBeNull();
    expect(joinEvent(null, {}, "vip-convoy", "2027-2-1", now)).toBeNull();
  });

  it("slows Energy drain in a great mood and speeds it in a low one", () => {
    expect(moodEnergyFactor(90)).toBe(0.9);
    expect(moodEnergyFactor(MOOD_REST)).toBe(1);
    expect(moodEnergyFactor(20)).toBe(1.1);
  });
});
