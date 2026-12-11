import { describe, expect, it } from "vitest";
import type { ShowView } from "../../shared/cinema";
import { cinemaShopId } from "../../shared/world/mall-shops";
import { CINEMA_PREFIX, keepPick, SEAT_POLL_MS, seatPrice } from "./CinemaCounter";

const show: ShowView = {
  id: "2027-3-4-3",
  doorsAt: 0,
  startsAt: 1,
  endsAt: 2,
  audi: 2,
  movie: { id: "ghost-mall", title: "Ghost Mall", genre: "Horror", rating: "A", tagline: "" },
  taken: [],
  prices: { classic: 220, prime: 300, recliner: 480 },
};

describe("cinema counter", () => {
  it("prices a seat by its class", () => {
    expect(seatPrice(show, "A3")).toBe(220);
    expect(seatPrice(show, "E9")).toBe(300);
    expect(seatPrice(show, "H1")).toBe(480);
  });

  it("answers the box office's shop id", () => {
    expect(cinemaShopId("v3s-mall").startsWith(CINEMA_PREFIX)).toBe(true);
  });
});

describe("live seat map", () => {
  it("polls every few seconds", () => {
    expect(SEAT_POLL_MS).toBeGreaterThanOrEqual(2_000);
    expect(SEAT_POLL_MS).toBeLessThanOrEqual(10_000);
  });

  it("keeps the picked seat while free and drops it once someone else buys it", () => {
    expect(keepPick({ shows: [show] }, show.id, "A3")).toBe("A3");
    expect(keepPick({ shows: [{ ...show, taken: ["A3"] }] }, show.id, "A3")).toBeNull();
    expect(keepPick({ shows: [] }, show.id, "A3")).toBeNull();
    expect(keepPick({ shows: [show] }, null, null)).toBeNull();
  });
});
