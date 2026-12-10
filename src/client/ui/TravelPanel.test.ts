import { describe, expect, it } from "vitest";
import type { TravelChoice } from "../bridge";
import { sheetNote } from "./TravelPanel";

const base: TravelChoice = {
  place: { kind: "station", id: "rajiv-chowk" },
  name: "Rajiv Chowk metro station",
  here: false,
  plan: null,
};

describe("sheetNote", () => {
  it("lists a few Outlets", () => {
    const note = sheetNote({ ...base, outlets: ["A", "B", "C", "D", "E", "F"] });
    expect(note).toBe("Yahan: A, B, C, D, E");
  });
  it("flags a first trip to a new city", () => {
    expect(sheetNote({ ...base, newCity: true })).toMatch(/^Naya shehar!/);
  });
  it("says when you are already here", () => {
    expect(sheetNote({ ...base, here: true, outlets: ["A"] })).toBe("Aap yahin ho. Yahan: A");
  });
});
