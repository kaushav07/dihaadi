import { afterEach, describe, expect, it, vi } from "vitest";
import { gameMoment } from "../../shared/metro-rules";
import { metroMoment } from "./world-day";

describe("metroMoment", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is the World Clock's own moment without a preview", () => {
    const now = Date.now();
    expect(metroMoment(now)).toEqual(gameMoment(now));
  });

  it("runs the trains late on the board in a previewed fog", () => {
    vi.stubGlobal("location", { search: "?season=winter&weather=fog" });
    expect(metroMoment(Date.now()).slowdown).toBe(1.25);
  });
});
