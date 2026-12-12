import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchShop = vi.fn();
vi.mock("./net/api", () => ({ fetchShop: () => fetchShop(), fetchLocation: async () => null }));

const { refreshShop } = await import("./shop-state");

describe("refreshShop", () => {
  beforeEach(() => fetchShop.mockReset());

  it("survives the network dropping, so the needs keep refreshing", async () => {
    fetchShop.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(refreshShop()).resolves.toBeNull();

    fetchShop.mockResolvedValueOnce({ needs: { bhookh: 60, energy: 75 }, bag: [], now: 1 });
    expect((await refreshShop())?.needs.energy).toBe(75);
  });
});
