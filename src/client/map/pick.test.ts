import { describe, expect, it } from "vitest";
import { pickNearest } from "./pick";

describe("pickNearest", () => {
  const cands = [
    { item: "a", x: 0, y: 0 },
    { item: "b", x: 10, y: 0 },
    { item: "hub", x: 6, y: 0, bonus: 4 },
  ];
  it("picks the closest within reach", () => {
    expect(pickNearest(cands, { x: 1, y: 0 }, 5)).toBe("a");
    expect(pickNearest(cands, { x: 50, y: 50 }, 5)).toBeNull();
  });
  it("lets a bonus win a near tie", () => {
    expect(pickNearest(cands, { x: 8, y: 0 }, 5)).toBe("hub");
  });
});
