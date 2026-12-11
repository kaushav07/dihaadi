import { describe, expect, it } from "vitest";
import { homeFurniture } from "./home-layout";

// The home-room map: floor x 1-10, y 1-7 (bed object at 1,1); bed 1-2,1; laptop 8-9,1; spawn 5,5; door 5,8.
const BED = { x: 1, y: 1 };
const TAKEN = new Set(["1,1", "2,1", "8,1", "9,1"]);
const WALKWAY = new Set(["5,5", "5,6", "5,7"]);

describe("home furniture", () => {
  for (const kind of ["pg", "1rk", "2bhk-share", null] as const)
    for (const owned of [
      { inverter: false, ro: false },
      { inverter: true, ro: true },
    ])
      it(`fits the room for ${kind ?? "the single room"} ${owned.inverter ? "with" : "without"} gadgets`, () => {
        const placed = homeFurniture(kind, owned, true);
        const keys = placed.map((p) => `${BED.x + p.dx},${BED.y + p.dy}`);
        expect(new Set(keys).size).toBe(keys.length);
        for (const k of keys) {
          const [x, y] = k.split(",").map(Number) as [number, number];
          expect(x).toBeGreaterThanOrEqual(1);
          expect(x).toBeLessThanOrEqual(10);
          expect(y).toBeGreaterThanOrEqual(1);
          expect(y).toBeLessThanOrEqual(7);
          expect(TAKEN.has(k)).toBe(false);
          expect(WALKWAY.has(k)).toBe(false);
        }
        for (const p of placed) expect(p.id).toBeGreaterThanOrEqual(384);
      });

  it("shows water cans until there is an RO, and the cooler only in summer", () => {
    const ids = (o: { inverter: boolean; ro: boolean }, summer: boolean) =>
      homeFurniture("1rk", o, summer).map((p) => p.id);
    expect(ids({ inverter: false, ro: false }, false)).toContain(387);
    expect(ids({ inverter: false, ro: true }, false)).not.toContain(387);
    expect(ids({ inverter: false, ro: false }, false)).not.toContain(386);
  });
});
