import { describe, expect, it } from "vitest";
import { outletKindSchema } from "../schema/world";
import { closedLine, formatHour, hourOf, isLateNight, isOpen, openingHours } from "./hours";

describe("opening hours", () => {
  it("has hours for every kind of Outlet", () => {
    for (const kind of outletKindSchema.options) expect(openingHours.kinds[kind], kind).toBeDefined();
  });

  it("keeps hotels open round the clock", () => {
    for (let h = 0; h < 24; h += 0.5) expect(isOpen("hotel", h)).toBe(true);
  });

  it("shuts most places late at night", () => {
    const open = outletKindSchema.options.filter((k) => isOpen(k, 3));
    expect(open).toContain("hotel");
    expect(open.length).toBeLessThanOrEqual(3);
  });

  it("opens everything at lunchtime", () => {
    for (const kind of outletKindSchema.options) expect(isOpen(kind, 13), kind).toBe(true);
  });

  it("runs late closings into the next day", () => {
    // Bars shut at 1 am: open at 00:30, shut at 01:30 and at 11:00.
    expect(isOpen("bar", 0.5)).toBe(true);
    expect(isOpen("bar", 1.5)).toBe(false);
    expect(isOpen("bar", 11)).toBe(false);
    expect(isOpen("bar", 23.9)).toBe(true);
  });

  it("opens on the hour and shuts on the hour", () => {
    expect(isOpen("cafe", 7.99)).toBe(false);
    expect(isOpen("cafe", 8)).toBe(true);
    expect(isOpen("cafe", 22.99)).toBe(true);
    expect(isOpen("cafe", 23)).toBe(false);
  });

  it("knows the quiet hours", () => {
    expect(isLateNight(23)).toBe(true);
    expect(isLateNight(2)).toBe(true);
    expect(isLateNight(5.9)).toBe(true);
    expect(isLateNight(6)).toBe(false);
    expect(isLateNight(18)).toBe(false);
  });

  it("reads the World Clock as a fraction of the day", () => {
    expect(hourOf({ hour: 21, minute: 30 })).toBe(21.5);
  });

  it("formats hours for a sign", () => {
    expect(formatHour(10)).toBe("10");
    expect(formatHour(22.5)).toBe("22:30");
    expect(formatHour(24)).toBe("midnight");
    expect(formatHour(25)).toBe("1 am");
  });

  it("tells you when to come back", () => {
    expect(closedLine("qsr", 23.5, 0)).toBe("Shutter down hai. Kal 10 baje aana.");
    expect(closedLine("qsr", 3, 0)).toBe("Shutter down hai. Aaj 10 baje aana.");
    for (let p = 0; p < 1; p += 0.2) expect(closedLine("cafe", 2, p)).not.toMatch(/[{}]/);
  });
});
