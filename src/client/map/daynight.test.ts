import { describe, expect, it } from "vitest";
import { nightness } from "./daynight";

describe("nightness", () => {
  it("is light at midday and dark at midnight", () => {
    expect(nightness(13)).toBe(0);
    expect(nightness(1)).toBe(1);
  });
  it("is in between at dusk and wraps round the day", () => {
    const dusk = nightness(19);
    expect(dusk).toBeGreaterThan(0.2);
    expect(dusk).toBeLessThan(0.8);
    expect(nightness(25)).toBe(nightness(1));
    expect(nightness(-11)).toBe(nightness(13));
  });
});
