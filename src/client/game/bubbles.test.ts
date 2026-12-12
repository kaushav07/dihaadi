import { describe, expect, it } from "vitest";
import { clearOfBubbles } from "./bubbles";

describe("clearOfBubbles", () => {
  const showing = [{ x: 100, y: 100, until: 2000 }];

  it("keeps a neighbouring hawker quiet while a bubble is up", () => {
    expect(clearOfBubbles({ x: 116, y: 108 }, showing, 1000)).toBe(false);
  });

  it("lets hawkers far apart, or after the bubble fades, call out", () => {
    expect(clearOfBubbles({ x: 300, y: 100 }, showing, 1000)).toBe(true);
    expect(clearOfBubbles({ x: 100, y: 160 }, showing, 1000)).toBe(true);
    expect(clearOfBubbles({ x: 116, y: 108 }, showing, 2500)).toBe(true);
  });
});
