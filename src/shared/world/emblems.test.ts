import { describe, expect, it } from "vitest";
import { companies } from "../companies";
import { outletKindSchema } from "../schema/world";
import { companyEmblem, EMBLEM_IDS, EMBLEM_ORDER, emblemBrand, outletEmblem } from "./emblems";
import { outlets } from "./outlets";

describe("emblems", () => {
  it("has at least 25 brands, every Company and every kind, each once", () => {
    expect(EMBLEM_IDS.brands.length).toBeGreaterThanOrEqual(25);
    expect(new Set(EMBLEM_ORDER).size).toBe(EMBLEM_ORDER.length);
    expect([...EMBLEM_IDS.kinds].sort()).toEqual([...outletKindSchema.options].sort());
    expect([...EMBLEM_IDS.companies].sort()).toEqual(companies.map((c) => c.id).sort());
  });

  it("finds the brand in a chain's name", () => {
    expect(emblemBrand("McDonald's")).toBe("mcdonalds");
    expect(emblemBrand("Domino's")).toBe("dominos");
    expect(emblemBrand("Cafe Coffee Day")).toBe("cafecoffeeday");
    expect(emblemBrand("Wow! Momo")).toBe("wowmomo");
    expect(emblemBrand("Wow Momo")).toBe("wowmomo");
    expect(emblemBrand("Blue Tokai Coffee Roasters")).toBe("bluetokai");
    expect(emblemBrand("Haldiram's Apollo")).toBe("haldirams");
    expect(emblemBrand("Taj Surajkund Resort & Spa")).toBe("taj");
    expect(emblemBrand("JW Marriott Aerocity")).toBe("marriott");
    expect(emblemBrand("Radisson Blu Noida")).toBe("radisson");
    expect(emblemBrand("PVR Plaza")).toBe("pvr");
    expect(emblemBrand("Social Saket")).toBe("social");
  });

  it("does not find brands inside other words", () => {
    expect(emblemBrand("Biryani Kitchen")).toBeUndefined();
    expect(emblemBrand("Sharma Sweets")).toBeUndefined();
  });

  it("gives brands their own frame and unknown names their kind's icon", () => {
    expect(outletEmblem("McDonald's", "qsr")).toBe(EMBLEM_ORDER.indexOf("mcdonalds"));
    expect(outletEmblem("Sharma Sweets", "sweets")).toBe(EMBLEM_ORDER.indexOf("sweets"));
    expect(outletEmblem("Roseate House", "hotel")).toBe(EMBLEM_ORDER.indexOf("hotel"));
    for (const kind of outletKindSchema.options) expect(outletEmblem("Nobody's", kind)).toBeGreaterThanOrEqual(0);
  });

  it("covers the most common chains in the outlet data", () => {
    const counts = new Map<string, number>();
    for (const list of Object.values(outlets)) for (const o of list) counts.set(o.name, (counts.get(o.name) ?? 0) + 1);
    const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10);
    for (const [name] of top.filter(([n]) => !/mall/i.test(n))) expect(emblemBrand(name), name).toBeDefined();
  });

  it("gives each parody Company its emblem", () => {
    for (const c of companies) expect(companyEmblem(c.id)).toBe(EMBLEM_ORDER.indexOf(c.id));
    expect(companyEmblem(undefined)).toBeUndefined();
    expect(companyEmblem("nobody")).toBeUndefined();
  });
});
