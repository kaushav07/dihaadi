import { describe, expect, it } from "vitest";
import { housingOption, newLease } from "../../shared/economy/housing";
import { countMilestone, newEconomy } from "../../shared/economy/state";
import { attendanceMonths, collectionStamps, friendships, playerEconomy } from "../db/schema";
import { socialKit } from "../friends/test-kit";

describe("/api/story", () => {
  it("needs a signed-in Player", async () => {
    expect((await socialKit().call("GET", "/story", undefined, false)).status).toBe(401);
  });

  it("starts at chapter 1 in the Sector 62 PG", async () => {
    const k = socialKit();
    await k.withLife();
    const { body } = await k.call("GET", "/story");
    expect((body.chapters as unknown[]).length).toBe(8);
    expect(body.current).toMatchObject({ n: 1, met: false, progress: [{ have: 0, need: 1 }] });
    expect((await k.call("POST", "/story/claim")).body).toMatchObject({ error: "not_yet" });
  });

  it("opens the next chapter once the goal is met and claimed, paying once", async () => {
    const k = socialKit();
    await k.withLife();
    const id = await k.playerId();
    await k.db.insert(friendships).values({ playerId: id, friendId: "bunty", points: 5, daily: {} });
    const before = await k.balance();
    const res = await k.call("POST", "/story/claim");
    expect(res.body).toMatchObject({ chapter: 1, reward: 200, bankBalance: before + 200 });
    const { body } = await k.call("GET", "/story");
    expect(body.current).toMatchObject({ n: 2, met: false });
    expect((body.chapters as { done: boolean }[])[0]?.done).toBe(true);
  });

  it("gates on days worked, places and dishes from other systems", async () => {
    const k = socialKit();
    await k.withLife();
    const id = await k.playerId();
    await k.db.insert(attendanceMonths).values({ playerId: id, month: "2027-04", present: 41 });
    await k.db.insert(collectionStamps).values([
      { playerId: id, kind: "place", itemId: "hub:cyber-city", at: new Date(0) },
      { playerId: id, kind: "dish", itemId: "parathe", at: new Date(0) },
    ]);
    const { body } = await k.call("GET", "/story");
    expect(body.facts).toMatchObject({ daysWorked: 41, placesVisited: 1, dishesEaten: 1, cyberCityVisits: 1 });
  });

  it("reads appraisals, promotions and home moves from the economy", async () => {
    const k = socialKit();
    await k.withLife();
    const id = await k.playerId();
    expect((await k.call("GET", "/story")).body.facts).toMatchObject({ appraisals: 0, houseMoves: 0, promotions: 0 });
    const pg = housingOption("pg-laxmi-nagar");
    if (!pg) throw new Error("no pg");
    const state = countMilestone(
      countMilestone({ ...newEconomy(), lease: newLease(pg, "2027-04") }, "appraisals"),
      "promotions",
    );
    await k.db.insert(playerEconomy).values({ playerId: id, state, rev: "r1" });
    const { body } = await k.call("GET", "/story");
    expect(body.facts).toMatchObject({ appraisals: 1, houseMoves: 1, promotions: 1 });
  });
});
