import { describe, expect, it } from "vitest";
import {
  cookedId,
  cookedThing,
  cookLevel,
  cookTier,
  DISHES,
  dish,
  nextLevelAt,
  planCook,
  plateCost,
  sabziPrice,
} from "./cooking";

describe("cooking at home", () => {
  it("prices sabzi by season: tamatar dear in the monsoon, pyaaz in autumn", () => {
    expect(sabziPrice("tamatar", 7)).toBeGreaterThan(sabziPrice("tamatar", 2) ?? 0);
    expect(sabziPrice("pyaaz", 10)).toBeGreaterThan(sabziPrice("pyaaz", 4) ?? 0);
    expect(sabziPrice("aloo", 3)).toBe(20);
    expect(sabziPrice("atta", 3)).toBeNull();
  });

  it("cooks from the pantry first", () => {
    const d = dish("maggi");
    if (!d) throw new Error("no maggi");
    expect(planCook(d, { maggi: 2 }, [{ id: "b1", itemId: "maggi" }])).toEqual({
      ok: true,
      opened: [],
      pantry: { maggi: 1 },
    });
  });

  it("opens packs from the bag as needed and keeps the rest in the pantry", () => {
    const d = dish("aloo-paratha");
    if (!d) throw new Error("no paratha");
    const plan = planCook(d, {}, [
      { id: "b1", itemId: "atta" },
      { id: "b2", itemId: "aloo" },
      { id: "b3", itemId: "aloo" },
    ]);
    expect(plan).toEqual({ ok: true, opened: ["b1", "b2"], pantry: { atta: 24, aloo: 4 } });
  });

  it("says what is missing", () => {
    const d = dish("dal-chawal");
    if (!d) throw new Error("no dal");
    const plan = planCook(d, { chawal: 3 }, [{ id: "b1", itemId: "pyaaz" }]);
    expect(plan).toEqual({ ok: false, missing: ["arhar-dal", "tamatar"] });
  });

  it("counts basmati as chawal", () => {
    const d = dish("rajma-chawal");
    if (!d) throw new Error("no rajma");
    const plan = planCook(d, { rajma: 1, pyaaz: 1, tamatar: 1 }, [{ id: "r", itemId: "mall-rice" }]);
    expect(plan.ok).toBe(true);
  });

  it("levels the skill up and cooks better with it", () => {
    expect(cookLevel(0)).toBe(1);
    expect(cookLevel(15)).toBe(3);
    expect(cookLevel(500)).toBe(5);
    expect(nextLevelAt(6)).toBe(15);
    expect(nextLevelAt(60)).toBeNull();
    const seeds = Array.from({ length: 200 }, (_, n) => `s${n}`);
    const avg = (level: number) => seeds.reduce((a, s) => a + cookTier(level, s), 0) / seeds.length;
    expect(avg(5)).toBeGreaterThan(avg(1));
    expect(seeds.some((s) => cookTier(1, s) === 0)).toBe(true);
  });

  it("puts a plate in the bag that fills you more the better it turned out", () => {
    const burnt = cookedThing(cookedId("dal-chawal", 0));
    const great = cookedThing(cookedId("dal-chawal", 3));
    expect(burnt?.kind).toBe("food");
    expect(great?.bhookh).toBeGreaterThan(burnt?.bhookh ?? 100);
    expect(cookedThing("ghar:biryani:1")).toBeUndefined();
    expect(cookedThing("maggi")).toBeUndefined();
  });

  it("is much cheaper than Zwiggy", () => {
    for (const d of DISHES) expect(plateCost(d, 7)).toBeLessThan(60);
  });
});
