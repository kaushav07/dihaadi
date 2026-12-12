import { describe, expect, it } from "vitest";
import {
  basePay,
  foodOutletsAt,
  GIG_APPS,
  GIG_RENTAL_FEE,
  type GigApp,
  gigLegKm,
  gigLegMinutes,
  gigTarget,
  gigWheels,
  isPeakHour,
  makeOffer,
  settleGig,
  surgeOf,
  wheelsReady,
} from "./gigs";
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

describe("gig wheels", () => {
  const scooter = { id: "s", model: "activa" as const, impoundedAt: null };
  const car = { id: "c", model: "wagonr" as const, impoundedAt: null };

  it("hands delivery partners a company e-bike unless they own a two-wheeler", () => {
    expect(gigWheels("zwiggy-partner", [], false)).toEqual({ kind: "company-ebike" });
    expect(gigWheels("zeptoh-rider", [car], false)).toEqual({ kind: "company-ebike" });
    expect(gigWheels("zwiggy-partner", [car, scooter], false)).toEqual({
      kind: "own",
      vehicleId: "s",
      model: "activa",
    });
    expect(gigWheels("zwiggy-partner", [{ ...scooter, impoundedAt: 1 }], false).kind).toBe("company-ebike");
  });

  it("makes ride apps use the Player's own vehicle of the right kind, or rent one for the day", () => {
    expect(gigWheels("ubar-driver", [car], false)).toMatchObject({ kind: "own", model: "wagonr" });
    expect(gigWheels("ubar-driver", [scooter], false)).toEqual({
      kind: "rental",
      vehicle: "car",
      fee: GIG_RENTAL_FEE.car,
      paid: false,
    });
    expect(wheelsReady(gigWheels("rapidoo", [], false))).toBe(false);
    expect(wheelsReady(gigWheels("rapidoo", [], true))).toBe(true);
    expect(wheelsReady(gigWheels("rapidoo", [scooter], false))).toBe(true);
  });

  it("takes travel time, never a fare, and a company e-bike is a little slower than a scooter", () => {
    const km = gigLegKm(5);
    expect(km).toBe(6);
    const ebike = gigLegMinutes({ kind: "company-ebike" }, km);
    const own = gigLegMinutes({ kind: "own", vehicleId: "s", model: "activa" }, km);
    expect(ebike).toBeGreaterThan(own);
    expect(own).toBeGreaterThan(0);
  });

  it("heads to the pickup first, then the drop", () => {
    const pickup = { kind: "station" as const, id: "a" };
    const drop = { kind: "station" as const, id: "b" };
    expect(gigTarget({ status: "to_pickup", pickup, drop })).toBe(pickup);
    expect(gigTarget({ status: "to_drop", pickup, drop })).toBe(drop);
  });
});
