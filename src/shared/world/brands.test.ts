import { describe, expect, it } from "vitest";
import { brandStyle } from "./brands";
import { outlets } from "./outlets";

const HEX = /^#[0-9a-f]{6}$/;

describe("brandStyle", () => {
  it("knows the famous ones", () => {
    expect(brandStyle("McDonald's", "qsr")).toEqual({ bg: "#da291c", fg: "#ffc72c" });
    expect(brandStyle("Starbucks", "cafe").bg).toBe("#00704a");
  });

  it("matches a brand inside a longer name, preferring the longest", () => {
    expect(brandStyle("Radisson Blu Marina", "hotel")).toEqual(brandStyle("Radisson", "hotel"));
    expect(brandStyle("PVR Select Citywalk", "cinema")).toEqual(brandStyle("PVR", "cinema"));
    expect(brandStyle("JW Marriott", "hotel")).not.toEqual(brandStyle("Marriott", "hotel"));
  });

  it("only matches a brand at the start of a word", () => {
    expect(brandStyle("ITC Maurya", "hotel")).toEqual(brandStyle("ITC", "hotel"));
    expect(brandStyle("Punjabi Kitchen", "restaurant")).toEqual(brandStyle("Somewhere Else", "restaurant"));
  });

  it("falls back to the kind's colours", () => {
    expect(brandStyle("Sharma Ji Ki Rasoi", "dhaba")).toEqual(brandStyle("Another Dhaba", "dhaba"));
    expect(brandStyle("Sharma Ji Ki Rasoi", "dhaba")).not.toEqual(brandStyle("Sharma Ji Ki Rasoi", "hotel"));
  });

  it("gives every listed Outlet two hex colours that differ", () => {
    for (const list of Object.values(outlets))
      for (const o of list) {
        const s = brandStyle(o.name, o.kind);
        expect(s.bg).toMatch(HEX);
        expect(s.fg).toMatch(HEX);
        expect(s.bg).not.toBe(s.fg);
      }
  });
});
