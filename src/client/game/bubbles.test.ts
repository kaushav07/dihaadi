import { describe, expect, it } from "vitest";
import { clearOfBubbles, clearOfSigns } from "./bubbles";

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

describe("clearOfSigns", () => {
  const bubble = { x: 90, y: 80, w: 40, h: 10 };

  it("leaves a bubble that covers no sign where it is", () => {
    expect(clearOfSigns(bubble, [{ x: 200, y: 80, w: 30, h: 8 }])).toBe(0);
  });

  it("lifts a bubble over the sign it would cover, or drops it under when that is nearer", () => {
    // The sign's top edge reaches into the bubble: over it is 5 px up, under it 15 px down.
    expect(clearOfSigns(bubble, [{ x: 110, y: 86, w: 30, h: 8 }])).toBe(-5);
    // The sign's bottom edge just reaches into the bubble: under it is the short way.
    expect(clearOfSigns(bubble, [{ x: 110, y: 74, w: 30, h: 8 }])).toBe(3);
  });

  it("clears every sign at once, and gives up rather than leave the view", () => {
    const signs = [
      { x: 110, y: 86, w: 30, h: 8 },
      { x: 60, y: 60, w: 30, h: 8 },
    ];
    const dy = clearOfSigns(bubble, signs);
    expect(dy).not.toBe(0);
    for (const s of signs) {
      const y = bubble.y + dy;
      expect(y + bubble.h <= s.y || y >= s.y + s.h || bubble.x + bubble.w <= s.x || s.x + s.w <= bubble.x).toBe(true);
    }
    expect(clearOfSigns(bubble, [{ x: 110, y: 82, w: 30, h: 50 }], 75)).toBe(0);
  });
});
