import { describe, expect, it } from "vitest";
import { festivalCue } from "./festival";

describe("festival music", () => {
  it("plays each festival's own cue out in the street", () => {
    expect(festivalCue(["diwali"], "street")).toBe("bells");
    expect(festivalCue(["holi"], "market")).toBe("dhol");
    expect(festivalCue(["navratri"], "park")).toBe("garba");
    expect(festivalCue(["dussehra"], "busy-street")).toBe("garba");
    expect(festivalCue(["christmas"], "mall")).toBe("chimes");
    expect(festivalCue(["new-year"], "street")).toBe("chimes");
  });

  it("is quiet on days without a musical festival", () => {
    expect(festivalCue([], "street")).toBeNull();
    expect(festivalCue(["republic-day"], "street")).toBeNull();
  });

  it("stays out of offices, the metro and the map, but comes Home for Diwali", () => {
    expect(festivalCue(["diwali"], "office")).toBeNull();
    expect(festivalCue(["holi"], "platform")).toBeNull();
    expect(festivalCue(["holi"], "map")).toBeNull();
    expect(festivalCue(["diwali"], "home")).toBe("bells");
  });

  it("picks the bigger festival when two fall together", () => {
    expect(festivalCue(["bhai-dooj", "diwali"], "street")).toBe("bells");
    expect(festivalCue(["durga-puja", "navratri"], "street")).toBe("garba");
  });
});
