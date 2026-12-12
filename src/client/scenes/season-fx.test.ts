import { describe, expect, it } from "vitest";
import { T } from "../../shared/world/tiles";
import { decorMotion, twinklePhase } from "./season-fx";

describe("festival decorations move", () => {
  it("kites bob and lights twinkle; the rest sit still", () => {
    expect(decorMotion(T.kite)).toBe("bob");
    expect(decorMotion(T.stringLights)).toBe("twinkle");
    expect(decorMotion(T.starLantern)).toBe("twinkle");
    expect(decorMotion(T.eidLantern)).toBe("twinkle");
    expect(decorMotion(T.marigoldGarland)).toBeNull();
    expect(decorMotion(T.road)).toBeNull();
  });

  it("neighbouring bulbs blink in turn", () => {
    expect(twinklePhase(4, 2)).not.toBe(twinklePhase(5, 2));
    expect(twinklePhase(4, 2)).toBe(twinklePhase(6, 2));
  });
});
