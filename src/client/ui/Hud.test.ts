import { describe, expect, it } from "vitest";
import { gameToReal } from "../../shared/clock";
import { gameClockLabel } from "./Hud";

describe("gameClockLabel", () => {
  it("shows the game date and a 24-hour time", () => {
    const real = gameToReal({ year: 2027, month: 3, day: 14, hour: 9, minute: 5 });
    expect(gameClockLabel(real)).toBe("14 Mar 2027 · 09:05");
  });
});
