import { describe, expect, it } from "vitest";
import { placesText, rishteError } from "./Rishte";

describe("Rishte words", () => {
  it("names the places a date or visit happens", () => {
    expect(placesText("mall", null)).toBe("any mall with a multiplex");
    expect(placesText(["station:khan-market"], null)).toMatch(/^Khan Market/);
    expect(placesText(["station:mandi-house", "station:barakhambha-road"], null)).toMatch(/^Mandi House.* or Barakham/);
  });

  it("says Rishte refusals in its own words and falls back to the economy's", () => {
    expect(rishteError("needs_job")).toMatch(/Naukri pakdo/);
    expect(rishteError("insufficient_funds")).toMatch(/Balance kam/);
  });
});
