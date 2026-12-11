import { describe, expect, it } from "vitest";
import { arrivalLine } from "./shop-state";

describe("arrivalLine", () => {
  it("knocks at Home, waits at the office gate, and finds you at the metro", () => {
    const momos = { name: "Steamed Momos (8 pc)", source: "zwiggy" };
    expect(arrivalLine(momos, "home")).toMatch(/knocks at your door.*Zwiggy: Steamed Momos/);
    expect(arrivalLine(momos, "hub")).toMatch(/office gate/);
    expect(arrivalLine({ name: "Toned Milk", source: "zeptoh" }, "station")).toMatch(/metro gate.*Zeptoh: Toned Milk/);
  });
});
