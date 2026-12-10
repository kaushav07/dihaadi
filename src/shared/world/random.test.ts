import { describe, expect, it } from "vitest";
import { mulberry32, seededRng, xmur3 } from "./random";

describe("seeded random", () => {
  it("hashes strings stably and differently", () => {
    expect(xmur3("cyber-city")).toBe(xmur3("cyber-city"));
    expect(xmur3("cyber-city")).not.toBe(xmur3("rajiv-chowk"));
  });

  it("repeats the same sequence for the same seed", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 20; i++) expect(a()).toBe(b());
  });

  it("stays in range", () => {
    const rng = seededRng("laxmi-nagar");
    for (let i = 0; i < 500; i++) {
      const n = rng.next();
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
      const k = rng.int(3, 7);
      expect(k).toBeGreaterThanOrEqual(3);
      expect(k).toBeLessThanOrEqual(7);
      expect(Number.isInteger(k)).toBe(true);
    }
  });

  it("shuffles without losing items", () => {
    const rng = seededRng("x");
    expect(rng.shuffle([1, 2, 3, 4, 5]).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(() => rng.pick([])).toThrow();
  });
});
