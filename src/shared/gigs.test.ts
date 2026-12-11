import { describe, expect, it } from "vitest";
import { basePay, foodOutletsAt, GIG_APPS, type GigApp, isPeakHour, makeOffer, settleGig, surgeOf } from "./gigs";
import { placeKey } from "./travel";

const from = { kind: "station" as const, id: "rajiv-chowk" };

describe("gigs", () => {
  it("offers a gig per app, near where the Player is, the same for the same seed", () => {
    for (const app of Object.keys(GIG_APPS) as GigApp[]) {
      const offer = makeOffer({ seed: `p1:${app}:0`, app, from, homeAreaId: "laxmi-nagar", hour: 15, rainy: false });
      expect(offer, app).not.toBeNull();
      if (!offer) continue;
      expect(placeKey(offer.pickup)).not.toBe(placeKey(offer.drop));
      expect(offer.km).toBeGreaterThanOrEqual(GIG_APPS[app].dropKm[0]);
      expect(offer.km).toBeLessThanOrEqual(GIG_APPS[app].dropKm[1]);
      expect(offer.pay.base).toBeGreaterThan(0);
      expect(makeOffer({ seed: `p1:${app}:0`, app, from, homeAreaId: "laxmi-nagar", hour: 15, rainy: false })).toEqual(
        offer,
      );
    }
  });

  it("sends food partners to a real Outlet's street", () => {
    const offer = makeOffer({
      seed: "x",
      app: "zwiggy-partner",
      from,
      homeAreaId: "laxmi-nagar",
      hour: 13,
      rainy: false,
    });
    expect(offer).not.toBeNull();
    if (!offer) return;
    expect(foodOutletsAt(offer.pickup, "laxmi-nagar").map((o) => o.name)).toContain(offer.pickupLabel);
    expect(offer.surge).toBe("peak");
  });

  it("pays realistic money, more in rain and at peak", () => {
    const plain = basePay("zwiggy-partner", 5, null);
    expect(plain.base).toBe(55);
    expect(basePay("zwiggy-partner", 5, "rain").surge).toBe(25);
    expect(basePay("rapidoo", 10, "peak").surge).toBeGreaterThan(0);
    expect(isPeakHour(20)).toBe(true);
    expect(surgeOf(10, true)).toBe("rain");
  });

  it("tips on time and docks the late", () => {
    const gig = { id: "g1", pay: { base: 50, surge: 0 }, deadlineAt: 1000 };
    const late = settleGig(gig, 2000);
    expect(late.late).toBe(true);
    expect(late.tip).toBe(0);
    expect(late.rating).toBeLessThanOrEqual(3);
    const ok = settleGig(gig, 500);
    expect(ok.rating).toBeGreaterThanOrEqual(4);
    expect(ok.total).toBe(50 + ok.tip);
  });
});
