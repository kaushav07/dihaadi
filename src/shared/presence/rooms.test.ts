import { describe, expect, it } from "vitest";
import { locationIdSchema } from "./protocol";
import { hallLocationId, mallShopLocationId, roomLocationId } from "./rooms";

describe("room presence ids", () => {
  it("makes a valid, stable id for a mall shop and a cinema show", () => {
    expect(mallShopLocationId("select-citywalk", "H&M")).toBe("shop-select-citywalk-h-and-m");
    expect(mallShopLocationId("select-citywalk", "Levi's")).toBe("shop-select-citywalk-levi-s");
    expect(hallLocationId("v3s-mall", "2027-3-4-3")).toBe("hall-v3s-mall-2027-3-4-3");
  });

  it("keeps long ids under 64 characters and still apart", () => {
    const a = roomLocationId(
      "shop",
      "a-very-long-mall-name-in-gurugram-sector-29",
      "Some Extremely Long Shop Name One",
    );
    const b = roomLocationId(
      "shop",
      "a-very-long-mall-name-in-gurugram-sector-29",
      "Some Extremely Long Shop Name Two",
    );
    for (const id of [a, b]) {
      expect(id.length).toBeLessThanOrEqual(64);
      expect(locationIdSchema.safeParse(id).success).toBe(true);
    }
    expect(a).not.toBe(b);
  });

  it("does not clash with offices and stations", () => {
    expect(roomLocationId("shop", "x", "y").startsWith("shop-")).toBe(true);
    expect(roomLocationId("", "")).toBe("room");
  });
});
