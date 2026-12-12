import { describe, expect, it } from "vitest";
import { collectionStamps, playerLocations } from "../db/schema";
import { at, socialKit } from "../friends/test-kit";

describe("/api/collections", () => {
  it("needs a signed-in Player", async () => {
    expect((await socialKit().call("GET", "/collections", undefined, false)).status).toBe(401);
  });

  it("stamps where the Player stands and Zones with a gate on their street", async () => {
    const k = socialKit();
    await k.withLife();
    expect((await k.call("POST", "/collections/stamp", {})).body).toEqual({
      stamped: [{ kind: "place", id: "area:noida-sector-62" }],
    });
    expect((await k.call("POST", "/collections/stamp", {})).body).toEqual({ stamped: [] });
    await k.moveTo("station:chandni-chowk");
    expect((await k.call("POST", "/collections/stamp", { zone: "india-gate" })).body).toMatchObject({
      error: "not_here",
    });
    const res = await k.call("POST", "/collections/stamp", { zone: "chawri-bazaar" });
    expect(res.body.stamped).toEqual([
      { kind: "place", id: "station:chandni-chowk" },
      { kind: "zone", id: "chawri-bazaar" },
    ]);
    const { body } = await k.call("GET", "/collections");
    expect(body.stations).toBe(1);
    expect((body.badges as { id: string; have: number }[]).find((b) => b.id === "bazaar-wala")?.have).toBe(1);
  });

  it("stamps nothing, without an error, while the Player is still on the road", async () => {
    const k = socialKit();
    await k.withLife();
    const arrivesAt = k.clock.now + 60_000;
    await k.db
      .insert(playerLocations)
      .values({
        playerId: await k.playerId(),
        place: "station:chandni-chowk",
        tripFrom: "home",
        departsAt: new Date(k.clock.now),
        arrivesAt: new Date(arrivesAt),
      })
      .onConflictDoUpdate({
        target: playerLocations.playerId,
        set: {
          place: "station:chandni-chowk",
          tripFrom: "home",
          departsAt: new Date(k.clock.now),
          arrivesAt: new Date(arrivesAt),
        },
      });
    const res = await k.call("POST", "/collections/stamp", { zone: "chawri-bazaar" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ stamped: [], arrivesAt, now: k.clock.now });
  });

  it("ticks a dish when it is eaten at its place", async () => {
    const k = socialKit();
    await k.withLife();
    await k.moveTo("station:chandni-chowk");
    k.clock.now = at(10);
    // Whatever the Gali sells, eating there ticks the parathe.
    const menu = await k.call("POST", "/shop/buy", { shop: "outlet:Paranthe Wali Gali", itemId: "aloo-parantha" });
    expect(menu.status).toBe(201);
    expect(menu.body.ticked).toEqual(["parathe"]);
    const again = await k.call("POST", "/shop/buy", { shop: "outlet:Paranthe Wali Gali", itemId: "lassi" });
    expect(again.body.ticked).toEqual([]);
    const { body } = await k.call("GET", "/collections");
    expect((body.dishes as { id: string; eaten: boolean }[]).find((d) => d.id === "parathe")?.eaten).toBe(true);
  });

  it("pays a finished badge once", async () => {
    const k = socialKit();
    await k.withLife();
    expect((await k.call("POST", "/collections/badges/mall-hopper/claim")).body).toMatchObject({ error: "not_yet" });
    const id = await k.playerId();
    const malls = ["select-citywalk", "dlf-promenade", "ambience-vasant-kunj", "dlf-emporio", "dlf-avenue-saket"];
    await k.db
      .insert(collectionStamps)
      .values(malls.map((itemId) => ({ playerId: id, kind: "zone" as const, itemId, at: new Date(0) })));
    const before = await k.balance();
    const res = await k.call("POST", "/collections/badges/mall-hopper/claim");
    expect(res.body).toMatchObject({ title: "Mall Hopper", bankBalance: before + 300 });
    expect((await k.call("POST", "/collections/badges/mall-hopper/claim")).body).toMatchObject({
      error: "already_claimed",
    });
    expect((await k.call("POST", "/collections/badges/nope/claim")).status).toBe(404);
  });
});
