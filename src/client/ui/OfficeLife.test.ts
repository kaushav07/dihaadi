import { describe, expect, it } from "vitest";
import { chipLabel, shiftLine } from "./OfficeLife";

describe("office life UI", () => {
  const shift = { date: "2027-03-09", startsAt: 100, lateAt: 200, endsAt: 300, punched: null };

  it("says what to do about today's shift", () => {
    expect(shiftLine({ employed: false, shift: null }, 0)).toBe("No Job yet.");
    expect(shiftLine({ employed: true, shift: null }, 0)).toBe("No shift right now.");
    expect(shiftLine({ employed: true, shift }, 150)).toContain("before you're late");
    expect(shiftLine({ employed: true, shift }, 250)).toContain("You're late");
    expect(shiftLine({ employed: true, shift: { ...shift, punched: "wfh" } }, 250)).toContain("from home");
  });

  it("labels the Manager chip with the mood", () => {
    expect(chipLabel({ manager: { mood: 85, emoji: "😄", label: "Khush" } })).toBe("😄 Manager: Khush");
  });
});
