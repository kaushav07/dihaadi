import { describe, expect, it } from "vitest";
import { hashSeed, pickWeighted, randomInt, seededRandom } from "./random";

describe("seeded randomness", () => {
  it("repeats for the same seed and differs for another", () => {
    const a = seededRandom("infosus:2027-03");
    const b = seededRandom("infosus:2027-03");
    const c = seededRandom("toggle:2027-03");
    const seqA = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(seqA);
    expect([c(), c(), c()]).not.toEqual(seqA);
    expect(hashSeed("x")).toBe(hashSeed("x"));
  });

  it("stays in range", () => {
    const r = seededRandom("range");
    for (let i = 0; i < 200; i++) {
      const n = randomInt(r, 2, 5);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(5);
    }
    expect(pickWeighted(r, ["only"], () => 1)).toBe("only");
    expect(pickWeighted(r, ["never", "always"], (x) => (x === "always" ? 1 : 0))).toBe("always");
  });
});
