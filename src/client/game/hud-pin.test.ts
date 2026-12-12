import { describe, expect, it } from "vitest";
import { UI_TOP } from "./constants";
import { hudPinOffset } from "./hud-pin";

describe("hudPinOffset", () => {
  it("leaves a sign alone when the top of the room shows below the top bar", () => {
    // The camera's view starts above the room by the bar's height: row 0 is just under the bar.
    expect(hudPinOffset(4, -UI_TOP / 4, 4)).toBe(0);
  });

  it("slides a cropped sign down to just below the top bar", () => {
    // The room is cropped by 8 world pixels: the view's top is at y = 8 - 16 = -8.
    const viewTop = 8 - UI_TOP / 4;
    const dy = hudPinOffset(3, viewTop, 4);
    expect(3 + dy).toBeGreaterThanOrEqual(viewTop + UI_TOP / 4);
    expect(dy).toBeLessThan(10);
  });
});
