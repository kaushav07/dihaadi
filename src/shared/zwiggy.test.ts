import { describe, expect, it } from "vitest";
import { isDelivered, zwiggyItem, zwiggyMenu } from "./zwiggy";

describe("zwiggy menu", () => {
  it("has unique dish ids", () => {
    const ids = zwiggyMenu.items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("finds a dish by id", () => {
    expect(zwiggyItem("momos")?.price).toBeGreaterThan(0);
    expect(zwiggyItem("caviar")).toBeUndefined();
  });

  it("delivers at the delivery time", () => {
    expect(isDelivered({ deliversAt: 10 }, 9)).toBe(false);
    expect(isDelivered({ deliversAt: 10 }, 10)).toBe(true);
  });
});
