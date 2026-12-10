import { describe, expect, it } from "vitest";
import { formatIst, nextResetUtc } from "./free-tier";

describe("nextResetUtc", () => {
  it("is the coming midnight UTC", () => {
    expect(nextResetUtc(Date.UTC(2026, 5, 10, 13, 45)).toISOString()).toBe("2026-06-11T00:00:00.000Z");
  });

  it("is still the coming midnight one millisecond before it", () => {
    expect(nextResetUtc(Date.UTC(2026, 5, 10, 23, 59, 59, 999)).toISOString()).toBe("2026-06-11T00:00:00.000Z");
  });

  it("is the next day exactly at midnight", () => {
    expect(nextResetUtc(Date.UTC(2026, 5, 11, 0, 0, 0, 0)).toISOString()).toBe("2026-06-12T00:00:00.000Z");
  });

  it("rolls over month and year ends", () => {
    expect(nextResetUtc(Date.UTC(2026, 11, 31, 23, 0)).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("formatIst", () => {
  it("shows midnight UTC as 05:30 IST", () => {
    expect(formatIst("2026-06-11T00:00:00.000Z")).toBe("05:30");
  });
});
