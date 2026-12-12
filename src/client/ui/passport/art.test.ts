import { describe, expect, it } from "vitest";
import { gameToReal } from "../../../shared/clock";
import { stampDate, stampTilt, tileOrigin, tileStyle } from "./art";

describe("passport stamp art", () => {
  it("finds a tile in the 4-wide tileset", () => {
    expect(tileOrigin(736)).toEqual({ x: 0, y: 2944 });
    expect(tileOrigin(751)).toEqual({ x: 48, y: 2992 });
  });

  it("shows a tile as a scaled sprite with units", () => {
    expect(tileStyle(737, 2)).toEqual({
      width: "32px",
      height: "32px",
      backgroundSize: "128px auto",
      backgroundPosition: "-32px -5888px",
    });
  });

  it("prints the game date earned", () => {
    expect(stampDate(gameToReal({ year: 2027, month: 4, day: 8, hour: 18, minute: 0 }))).toBe("8 Apr 2027");
  });

  it("tilts each stamp a little, the same way every time", () => {
    const t = stampTilt("food:parathe");
    expect(stampTilt("food:parathe")).toBe(t);
    expect(Math.abs(t)).toBeLessThanOrEqual(6);
  });
});
