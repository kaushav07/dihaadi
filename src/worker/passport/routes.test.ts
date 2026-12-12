import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { REAL_DAY_MS } from "../../shared/clock";
import { normalizeEconomy } from "../../shared/economy/state";
import { collectionStamps, friendPlans, friendships, playerEconomy } from "../db/schema";
import { socialKit } from "../friends/test-kit";

type Fresh = { id: string; name: string; art: number }[];
type Page = { id: string; stamps: { id: string; earnedAt: number | null; have: number; need: number }[] };

describe("/api/passport", () => {
  it("needs a signed-in Player with a Life", async () => {
    const k = socialKit();
    expect((await k.call("GET", "/passport", undefined, false)).status).toBe(401);
  });

  it("earns stamps from collection stamps once, with the date, and toasts them once", async () => {
    const k = socialKit();
    await k.withLife();
    const playerId = await k.playerId();
    const at = new Date(k.clock.now);
    await k.db.insert(collectionStamps).values([
      { playerId, kind: "place", itemId: "station:begumpul", at },
      { playerId, kind: "zone", itemId: "india-gate", at },
      { playerId, kind: "dish", itemId: "parathe", at },
    ]);
    const first = await k.call("POST", "/passport/check");
    const ids = (first.body.fresh as Fresh).map((f) => f.id);
    expect(ids).toEqual(
      expect.arrayContaining(["metro:first-ride", "metro:meerut", "landmark:india-gate", "food:parathe"]),
    );
    expect((first.body.fresh as Fresh).find((f) => f.id === "food:parathe")?.name).toBe("Rabri paratha");
    expect((await k.call("POST", "/passport/check")).body.fresh).toEqual([]);

    const book = await k.call("GET", "/passport");
    const pages = book.body.pages as Page[];
    expect(pages.map((p) => p.id)).toEqual(["metro", "food", "landmarks", "life", "social"]);
    const gate = pages.find((p) => p.id === "landmarks")?.stamps.find((s) => s.id === "landmark:india-gate");
    expect(gate?.earnedAt).toBe(k.clock.now);
  });

  it("earns the Murthal, Bhai-log, wedding, haggle and anniversary stamps", async () => {
    const k = socialKit();
    await k.withLife();
    const playerId = await k.playerId();
    const now = new Date(k.clock.now);
    await k.call("GET", "/passport"); // makes the economy document
    await k.db
      .insert(friendPlans)
      .values({ playerId, planId: "murthal@2027-4-10", status: "done", acceptedAt: now, doneAt: now });
    await k.db
      .insert(friendships)
      .values(["a", "b", "c", "d", "e"].map((friendId) => ({ playerId, friendId, points: 90, daily: {} })));
    const row = await k.db.select().from(playerEconomy).where(eq(playerEconomy.playerId, playerId)).get();
    const state = normalizeEconomy(row?.state);
    await k.db
      .update(playerEconomy)
      .set({
        state: { ...state, moodEvents: { baraat: "2027-4-8" }, bazaar: { bachat: 40, deals: 1, best: null } },
        rev: "x",
      })
      .where(eq(playerEconomy.playerId, playerId));
    k.clock.now += 12 * REAL_DAY_MS;
    const ids = ((await k.call("POST", "/passport/check")).body.fresh as Fresh).map((f) => f.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "food:murthal",
        "social:bhai-log",
        "social:wedding",
        "life:first-haggle",
        "life:anniversary",
      ]),
    );
  });

  it("makes a share card without private data", async () => {
    const k = socialKit();
    await k.withLife();
    const { body } = await k.call("GET", "/passport");
    const card = body.card as Record<string, unknown>;
    expect(card).toMatchObject({ name: "Asha", jobTitle: null, salaryBand: "Naukri ki talaash mein", daysInDelhi: 0 });
    expect(typeof card.area).toBe("string");
    expect(JSON.stringify(card)).not.toMatch(/12000|12,000|email|balance/i);
  });
});
