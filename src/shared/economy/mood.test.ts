import { describe, expect, it } from "vitest";
import { HAGGLE_MOOD_DAILY } from "../haggle";
import { MOOD_REST, moodAt } from "./family";
import {
  ANIMAL_MOOD_DAILY,
  enjoyTreat,
  haggleLift,
  joinEvent,
  moodBadge,
  moodEnergyFactor,
  moodWorkFactor,
  petAnimal,
  TREAT_MOOD,
  withMood,
} from "./mood";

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

describe("animals and the mood", () => {
  const day = "2027-2-10";

  it("lifts the mood by what the line promises, once per animal a day", () => {
    const first = petAnimal(null, {}, "dog", "pet", "s:dog:0", day, 0);
    expect(first?.delta).toBe(2);
    expect(petAnimal(first?.mood ?? null, first?.log ?? {}, "dog", "pet", "s:dog:0", day, 0)).toBeNull();
    expect(petAnimal(null, {}, "cow", "feed", "s:cow:0", day, 0)?.delta).toBe(3);
    expect(petAnimal(null, {}, "dog", "feed", "s:dog:0", day, 0)).toBeNull();
  });

  it("stops after the day's lot of animals, keeps street events, and forgets yesterday's animals", () => {
    let log: Record<string, string> = { baraat: day };
    for (let n = 0; n < ANIMAL_MOOD_DAILY; n++)
      log = petAnimal(null, log, "cat", "pet", `s:cat:${n}`, day, 0)?.log ?? log;
    expect(petAnimal(null, log, "cat", "pet", "s:cat:99", day, 0)).toBeNull();
    const tomorrow = petAnimal(null, log, "cat", "pet", "s:cat:0", "2027-2-11", 0);
    expect(tomorrow?.log).toEqual({ baraat: day, "animal:s:cat:0": "2027-2-11" });
  });
});

describe("an ice cream at India Gate", () => {
  const now = 1_000_000;

  it("lifts the mood, more on a Sunday", () => {
    const weekday = enjoyTreat(null, {}, "india-gate", false, "2027-3-4", now);
    const sunday = enjoyTreat(null, {}, "india-gate", true, "2027-3-7", now);
    expect(weekday?.delta).toBe(TREAT_MOOD["india-gate"].everyday);
    expect(sunday?.delta).toBe(TREAT_MOOD["india-gate"].sunday);
    expect(TREAT_MOOD["india-gate"].sunday).toBeGreaterThan(TREAT_MOOD["india-gate"].everyday);
    expect(moodAt(sunday?.mood ?? null, now)).toBe(moodAt(null, now) + TREAT_MOOD["india-gate"].sunday);
  });

  it("lifts it once a game day, however many cones", () => {
    const first = enjoyTreat(null, {}, "india-gate", true, "2027-3-7", now);
    if (!first) throw new Error("no lift");
    expect(enjoyTreat(first.mood, first.log, "india-gate", true, "2027-3-7", now)).toBeNull();
    expect(enjoyTreat(first.mood, first.log, "india-gate", false, "2027-3-8", now)?.delta).toBeGreaterThan(0);
  });

  it("keeps the street events in the log", () => {
    const r = enjoyTreat(null, { baraat: "2027-3-7" }, "india-gate", true, "2027-3-7", now);
    expect(r?.log).toEqual({ baraat: "2027-3-7", "treat:india-gate": "2027-3-7" });
  });
});

describe("haggleLift", () => {
  it("lifts the mood for a few good haggles a day, then stops until tomorrow", () => {
    let log: Record<string, string> = { baraat: "2026-1-1" };
    let mood = null as Parameters<typeof haggleLift>[0];
    for (let n = 0; n < HAGGLE_MOOD_DAILY; n++) {
      const won = haggleLift(mood, log, 2, `${n}`, "2026-1-2", 1000);
      if (!won) throw new Error("expected a lift");
      expect(won.delta).toBe(2);
      mood = won.mood;
      log = won.log;
    }
    expect(haggleLift(mood, log, 2, "x", "2026-1-2", 1000)).toBeNull();
    const tomorrow = haggleLift(mood, log, 4, "y", "2026-1-3", 1000);
    expect(tomorrow?.delta).toBe(4);
    expect(tomorrow?.log.baraat).toBe("2026-1-1");
    expect(Object.keys(tomorrow?.log ?? {}).filter((k) => k.startsWith("haggle:"))).toEqual(["haggle:y"]);
  });

  it("gives nothing for a deal that was not a good one", () => {
    expect(haggleLift(null, {}, 0, "a", "2026-1-2", 1000)).toBeNull();
  });
});
