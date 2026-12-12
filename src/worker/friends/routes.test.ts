import { describe, expect, it } from "vitest";
import { friendships } from "../db/schema";
import { at, socialKit } from "./test-kit";

describe("/api/friends", () => {
  it("needs a signed-in Player", async () => {
    const k = socialKit();
    expect((await k.call("GET", "/friends", undefined, false)).status).toBe(401);
  });

  it("lists the four friends, who is around, and their messages", async () => {
    const k = socialKit();
    await k.withLife();
    k.clock.now = at(21);
    const { body } = await k.call("GET", "/friends");
    const friends = body.friends as { id: string; here: boolean; level: number }[];
    expect(friends.map((f) => f.id)).toEqual(["bunty", "ritika", "sameer", "ramesh"]);
    expect(friends.filter((f) => f.here).map((f) => f.id)).toEqual(["bunty", "sameer", "ramesh"]);
    expect((body.threads as unknown[]).length).toBe(4);
    expect(body.plans).toEqual([]);
  });

  it("words the friends' messages for the Player's real home", async () => {
    const k = socialKit();
    await k.withLife("greater-noida", "greater-noida-west");
    k.clock.now = at(21);
    const { body } = await k.call("GET", "/friends");
    expect(body.home).toEqual({ kind: "single-room", areaName: "Greater Noida West", rent: 7_000 });
    const threads = body.threads as { friendId: string; status: string; messages: { text: string }[] }[];
    const bunty = threads.find((t) => t.friendId === "bunty");
    expect(bunty?.status).toContain("kamra wala, Greater Noida West");
    expect(bunty?.messages[0]?.text).toContain("Greater Noida West");
    expect(JSON.stringify(threads)).not.toMatch(/\{(area|home|landlord|aunty|rent)\}/);
  });

  it("chats once a day, and the points add up to a level", async () => {
    const k = socialKit();
    await k.withLife();
    k.clock.now = at(21);
    const first = await k.call("POST", "/friends/bunty/chat");
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ points: 2, level: 0 });
    expect((await k.call("POST", "/friends/bunty/chat")).body).toMatchObject({ error: "already_today" });
    k.clock.now = at(21, 9);
    expect((await k.call("POST", "/friends/bunty/chat")).body).toMatchObject({ points: 4 });
    k.clock.now = at(21, 10);
    expect((await k.call("POST", "/friends/bunty/chat")).body).toMatchObject({ points: 6, level: 1, levelUp: true });
  });

  it("only where and when the friend is", async () => {
    const k = socialKit();
    await k.withLife();
    k.clock.now = at(13);
    expect((await k.call("POST", "/friends/bunty/chat")).body).toMatchObject({ error: "not_here" });
    await k.moveTo("hub:noida-sector-62");
    expect((await k.call("POST", "/friends/ritika/chai")).status).toBe(200);
    expect((await k.call("POST", "/friends/ritika/eat")).status).toBe(400);
    expect((await k.call("POST", "/friends/nobody/chat")).status).toBe(404);
    expect((await k.call("POST", "/friends/ritika/dance")).status).toBe(404);
  });

  it("charges for chai and gives energy", async () => {
    const k = socialKit();
    await k.withLife();
    await k.moveTo("hub:noida-sector-62");
    k.clock.now = at(12);
    const before = await k.balance();
    const res = await k.call("POST", "/friends/ritika/chai");
    expect(res.body.bankBalance).toBe(before - 20);
    expect((res.body.needs as { energy: number }).energy).toBeGreaterThan(0);
    await k.setBalance(5);
    k.clock.now = at(12, 9);
    expect((await k.call("POST", "/friends/ritika/chai")).status).toBe(402);
  });

  it("helps once a week", async () => {
    const k = socialKit();
    await k.withLife();
    k.clock.now = at(21);
    expect((await k.call("POST", "/friends/bunty/help")).body).toMatchObject({ points: 6 });
    k.clock.now = at(21, 9);
    expect((await k.call("POST", "/friends/bunty/help")).body).toMatchObject({ error: "already_this_week" });
    k.clock.now = at(21, 12);
    expect((await k.call("POST", "/friends/bunty/help")).status).toBe(200);
  });

  describe("weekend plans", () => {
    it("are accepted from the phone and kept by turning up", async () => {
      const k = socialKit();
      await k.withLife();
      const id = await k.playerId();
      for (const friendId of ["bunty", "ritika", "sameer"])
        await k.db.insert(friendships).values({ playerId: id, friendId, points: 10, daily: {} });
      const plans = (await k.call("GET", "/friends")).body.plans as {
        planId: string;
        places: string[];
        date: { day: number };
        hours: { from: number };
      }[];
      expect(plans).toHaveLength(2);
      const plan = plans[0];
      if (!plan) throw new Error("no plan");
      expect((await k.call("POST", `/friends/plans/${plan.planId}/keep`)).body).toMatchObject({ error: "not_today" });
      expect((await k.call("POST", `/friends/plans/${plan.planId}/accept`)).status).toBe(201);
      expect((await k.call("POST", `/friends/plans/${plan.planId}/accept`)).status).toBe(409);
      k.clock.now = at(plan.hours.from + 1, plan.date.day);
      expect((await k.call("POST", `/friends/plans/${plan.planId}/keep`)).body).toMatchObject({ error: "wrong_place" });
      await k.moveTo(plan.places[0] as string);
      const kept = await k.call("POST", `/friends/plans/${plan.planId}/keep`);
      expect(kept.status).toBe(200);
      expect(kept.body.points).toBe(8);
      expect((await k.call("POST", `/friends/plans/${plan.planId}/keep`)).status).toBe(409);
    });

    it("refuses plans nobody offered", async () => {
      const k = socialKit();
      await k.withLife();
      expect((await k.call("POST", "/friends/plans/hauz-khas@2027-4-10/accept")).body).toMatchObject({
        error: "not_offered",
      });
      expect((await k.call("POST", "/friends/plans/bogus/accept")).status).toBe(404);
    });
  });

  describe("the ₹500 loan", () => {
    it("is asked once Bunty is a Dost, lent, chased and returned", async () => {
      const k = socialKit();
      await k.withLife();
      expect((await k.call("POST", "/friends/loan/lend")).body).toMatchObject({ error: "not_asked" });
      await k.db.insert(friendships).values({ playerId: await k.playerId(), friendId: "bunty", points: 15, daily: {} });
      expect((await k.call("GET", "/friends")).body.loan).toMatchObject({ offered: true });
      const start = await k.balance();
      expect((await k.call("POST", "/friends/loan/lend")).body.bankBalance).toBe(start - 500);
      expect((await k.call("POST", "/friends/loan/lend")).status).toBe(409);
      expect((await k.call("POST", "/friends/loan/remind")).body).toMatchObject({ status: "lent", reminders: 1 });
      expect((await k.call("POST", "/friends/loan/remind")).body).toMatchObject({ reminders: 2 });
      // Third reminder, but too soon: another excuse.
      expect((await k.call("POST", "/friends/loan/remind")).body).toMatchObject({ reminders: 3 });
      k.clock.now = at(18, 13);
      const back = await k.call("POST", "/friends/loan/remind");
      expect(back.body).toMatchObject({ status: "returned", bankBalance: start });
      expect((await k.call("POST", "/friends/loan/remind")).status).toBe(409);
    });

    it("can be refused", async () => {
      const k = socialKit();
      await k.withLife();
      await k.db.insert(friendships).values({ playerId: await k.playerId(), friendId: "bunty", points: 15, daily: {} });
      expect((await k.call("POST", "/friends/loan/decline")).status).toBe(200);
      expect((await k.call("POST", "/friends/loan/lend")).status).toBe(409);
    });
  });
});
