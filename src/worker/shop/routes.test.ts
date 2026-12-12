import { beforeEach, describe, expect, it } from "vitest";
import { addGameMinutes, gameToReal } from "../../shared/clock";
import { TREAT_MOOD } from "../../shared/economy/mood";
import { START_OVER_PHRASE } from "../../shared/life";
import { NEEDS_START } from "../../shared/needs";
import { shopItem, ZEPTOH } from "../../shared/shop";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { lives, playerItems, playerLocations, playerNeeds } from "../db/schema";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
/** 14:00 on the World Clock: everything is open. */
const START = gameToReal({ year: 2027, month: 3, day: 4, hour: 14, minute: 0 });
const TIKKI = shopItem("mcaloo-tikki")?.price ?? 0;

let db: Db;
let app: ReturnType<typeof createApp>;
let now: number;

beforeEach(() => {
  db = createTestDb();
  now = START;
  let ids = 0;
  app = createApp({
    presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
    identify: async () => null,
    db: () => db,
    oauth: () => null,
    now: () => now,
    newId: () => `p${++ids}`,
  });
});

function call(cookie: string | null, method: string, path: string, body?: unknown) {
  return app.request(
    `${BASE}/api${path}`,
    {
      method,
      headers: { ...json, ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
}

const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "laxmi-nagar" };

/** A signed-in Player with ₹12,000, at Home in Laxmi Nagar. */
async function withLife(): Promise<string> {
  const res = await call(null, "POST", "/auth/dev-login", { name: "Asha" });
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  return cookie;
}

type State = { needs: { bhookh: number; energy: number }; bag: { itemId: string; availableAt: number }[] };
const state = async (cookie: string) => (await (await call(cookie, "GET", "/shop")).json()) as State;
const balance = async (cookie: string) =>
  ((await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number }).bankBalance;

describe("/api/shop", () => {
  it("needs a signed-in Player", async () => {
    expect((await call(null, "GET", "/shop")).status).toBe(401);
    expect((await call(null, "POST", "/shop/buy", { shop: "street:chai", itemId: "cutting-chai" })).status).toBe(401);
  });

  it("starts with fresh needs and an empty bag", async () => {
    const cookie = await withLife();
    expect(await state(cookie)).toEqual({ needs: NEEDS_START, bag: [], now });
  });

  it("sells at an Outlet in the Player's street and eats it there", async () => {
    const cookie = await withLife();
    now = addGameMinutes(START, 300);
    const hungry = (await state(cookie)).needs;
    const res = await call(cookie, "POST", "/shop/buy", { shop: "outlet:McDonald's", itemId: "mcaloo-tikki" });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { needs: { bhookh: number }; bankBalance: number; ate: boolean };
    expect(body.ate).toBe(true);
    expect(body.bankBalance).toBe(12000 - TIKKI);
    expect(body.needs.bhookh).toBeGreaterThan(hungry.bhookh);
    expect((await state(cookie)).needs.bhookh).toBe(body.needs.bhookh);
  });

  it("refuses shops that are not here, items not on the menu, and shut Outlets", async () => {
    const cookie = await withLife();
    expect((await call(cookie, "POST", "/shop/buy", { shop: "outlet:Starbucks", itemId: "sbux-latte" })).status).toBe(
      404,
    );
    expect((await call(cookie, "POST", "/shop/buy", { shop: "street:canteen", itemId: "canteen-chai" })).status).toBe(
      404,
    );
    expect((await call(cookie, "POST", "/shop/buy", { shop: "outlet:McDonald's", itemId: "sbux-latte" })).status).toBe(
      400,
    );
    now = gameToReal({ year: 2027, month: 3, day: 5, hour: 4, minute: 0 });
    const shut = await call(cookie, "POST", "/shop/buy", { shop: "outlet:McDonald's", itemId: "mcaloo-tikki" });
    expect(shut.status).toBe(409);
    expect(await balance(cookie)).toBe(12000);
  });

  it("sells multiplex snacks at a mall whose gate is on the Player's street, eaten there and then", async () => {
    const cookie = await withLife();
    now = gameToReal({ year: 2027, month: 3, day: 5, hour: 15, minute: 0 });
    const res = await call(cookie, "POST", "/shop/buy", {
      shop: "mall:v3s-mall/Cinepolis Snacks",
      itemId: "popcorn-caramel",
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { ate: boolean; needs: { bhookh: number }; bankBalance: number };
    expect(body.ate).toBe(true);
    expect(body.bankBalance).toBe(12000 - (shopItem("popcorn-caramel")?.price ?? 0));
    expect((await state(cookie)).bag).toEqual([]);
    const far = await call(cookie, "POST", "/shop/buy", {
      shop: "mall:select-citywalk/PVR Snacks",
      itemId: "popcorn-salted",
    });
    expect(far.status).toBe(404);
    // Tickets are sold seat by seat at the cinema's counter, not as a snack.
    const ticket = await call(cookie, "POST", "/shop/buy", {
      shop: "mall:v3s-mall/Cinepolis Box Office",
      itemId: "movie-show",
    });
    expect(ticket.status).toBe(400);
  });

  it("bags new clothes from a mall shop and gives a small lift, in one go", async () => {
    const cookie = await withLife();
    now = gameToReal({ year: 2027, month: 3, day: 5, hour: 15, minute: 0 });
    const before = (await state(cookie)).needs.energy;
    const res = await call(cookie, "POST", "/shop/buy", { shop: "mall:v3s-mall/Van Heusen", itemId: "brand-shirt" });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { ate: boolean; needs: { energy: number } };
    expect(body.ate).toBe(false);
    expect(body.needs.energy).toBe(Math.min(100, before + (shopItem("brand-shirt")?.energy ?? 0)));
    const after = await state(cookie);
    expect(after.bag.map((b) => b.itemId)).toEqual(["brand-shirt"]);
    expect(after.needs.energy).toBe(body.needs.energy);
  });

  it("puts takeaway and goods in the bag, and eats from it later", async () => {
    const cookie = await withLife();
    const take = await call(cookie, "POST", "/shop/buy", {
      shop: "street:mother-dairy",
      itemId: "chocobar",
      eat: false,
    });
    expect(take.status).toBe(201);
    const goods = await call(cookie, "POST", "/shop/buy", { shop: "street:chemist", itemId: "dolo" });
    expect(((await goods.json()) as { ate: boolean }).ate).toBe(false);
    expect((await state(cookie)).bag.map((b) => b.itemId)).toEqual(["chocobar", "dolo"]);
    expect((await call(cookie, "POST", "/shop/eat", { itemId: "dolo" })).status).toBe(400);
    const ate = await call(cookie, "POST", "/shop/eat", { itemId: "chocobar" });
    expect(ate.status).toBe(200);
    expect((await state(cookie)).bag.map((b) => b.itemId)).toEqual(["dolo"]);
    expect((await call(cookie, "POST", "/shop/eat", { itemId: "chocobar" })).status).toBe(404);
  });

  it("charges nothing when the wallet is short", async () => {
    const cookie = await withLife();
    await db.run("update lives set bank_balance = 5");
    expect((await call(cookie, "POST", "/shop/buy", { shop: "street:chai", itemId: "cutting-chai" })).status).toBe(402);
    expect((await call(cookie, "POST", "/shop/buy", { shop: "street:kirana", itemId: "atta" })).status).toBe(402);
    expect(await balance(cookie)).toBe(5);
    expect(await db.select().from(playerItems)).toHaveLength(0);
    expect(await db.select().from(playerNeeds)).toHaveLength(0);
  });

  it("delivers Zeptoh groceries in about ten minutes", async () => {
    const cookie = await withLife();
    const res = await call(cookie, "POST", "/shop/zeptoh", { basket: [{ itemId: "toned-milk", qty: 2 }] });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { total: number; arrivesAt: number; minutes: number };
    expect(body.minutes).toBeGreaterThanOrEqual(ZEPTOH.minutes);
    expect(await balance(cookie)).toBe(12000 - body.total);
    expect((await call(cookie, "POST", "/shop/eat", { itemId: "toned-milk" })).status).toBe(404);
    now = body.arrivesAt;
    expect((await call(cookie, "POST", "/shop/eat", { itemId: "toned-milk" })).status).toBe(200);
    expect((await call(cookie, "POST", "/shop/zeptoh", { basket: [{ itemId: "jeans", qty: 1 }] })).status).toBe(400);
  });

  it("takes a full Zeptoh basket in one go", async () => {
    const cookie = await withLife();
    const res = await call(cookie, "POST", "/shop/zeptoh", { basket: [{ itemId: "bread", qty: ZEPTOH.maxItems }] });
    expect(res.status).toBe(201);
    expect(await db.select().from(playerItems)).toHaveLength(ZEPTOH.maxItems);
  });

  it("puts a Zwiggy order in the bag for when it arrives", async () => {
    const cookie = await withLife();
    const res = await call(cookie, "POST", "/food/order", { itemId: "momos" });
    const { order } = (await res.json()) as { order: { deliversAt: number } };
    expect((await state(cookie)).bag).toMatchObject([{ itemId: "zwiggy:momos", availableAt: order.deliversAt }]);
    expect((await call(cookie, "POST", "/shop/eat", { itemId: "zwiggy:momos" })).status).toBe(404);
    now = order.deliversAt;
    expect((await call(cookie, "POST", "/shop/eat", { itemId: "zwiggy:momos" })).status).toBe(200);
  });

  it("forgets needs and the bag when the Life starts over", async () => {
    const cookie = await withLife();
    await call(cookie, "POST", "/shop/buy", { shop: "street:kirana", itemId: "atta" });
    await call(cookie, "POST", "/shop/buy", { shop: "street:chai", itemId: "cutting-chai" });
    await call(cookie, "DELETE", "/life", { confirm: START_OVER_PHRASE });
    expect(await db.select().from(playerItems)).toHaveLength(0);
    expect(await db.select().from(playerNeeds)).toHaveLength(0);
  });

  it("pauses needs while the Player is away, counting only a nap's worth", async () => {
    const cookie = await withLife();
    // Playing for two game hours, the HUD re-reading needs every 20 s.
    const played = addGameMinutes(START, 120);
    for (now = START; now < played; now += 20_000) await state(cookie);
    now = played;
    const before = (await state(cookie)).needs;
    expect(before).toEqual({ bhookh: NEEDS_START.bhookh - 10, energy: NEEDS_START.energy - 8 });
    // Away for eight real hours (ten game days), then back: two more game hours, no more. ("Seen"
    // is written once a real minute, so up to half a game hour of the last stretch may go uncounted.)
    now = played + 8 * 60 * 60_000;
    const back = (await state(cookie)).needs;
    expect(back.bhookh).toBeGreaterThanOrEqual(before.bhookh - 10);
    expect(back.bhookh).toBeLessThanOrEqual(before.bhookh - 7);
    expect(back.energy).toBeGreaterThanOrEqual(before.energy - 8);
    expect(back.energy).toBeLessThanOrEqual(before.energy - 6);
    // And from there they run down with the clock again.
    const later = addGameMinutes(now, 60);
    for (; now < later; now += 20_000) await state(cookie);
    now = later;
    expect((await state(cookie)).needs).toEqual({ bhookh: back.bhookh - 5, energy: back.energy - 4 });
  });

  it("restamps needs once after time away, and notes being seen only now and then", async () => {
    const cookie = await withLife();
    await state(cookie);
    const first = await db.select().from(playerNeeds).get();
    now += 30_000;
    await state(cookie);
    expect(await db.select().from(playerNeeds).get()).toEqual(first);
    now += 60_000;
    await state(cookie);
    expect((await db.select().from(playerNeeds).get())?.seenAt?.getTime()).toBe(now);
  });
});

describe("ice cream on the India Gate lawns", () => {
  const cart = { shop: "vendor:Ice-cream Wala", itemId: "ts-chocobar" };
  const mood = async (cookie: string) =>
    ((await (await call(cookie, "GET", "/economy/mood")).json()) as { mood: { value: number } }).mood.value;

  /** Out on Central Secretariat's street, whose gate opens onto India Gate. */
  async function atIndiaGate(cookie: string) {
    const row = await db.select({ playerId: lives.playerId }).from(lives).get();
    await db.insert(playerLocations).values({ playerId: row?.playerId ?? "", place: "station:central-secretariat" });
    return cookie;
  }

  it("lifts the mood once a day, and more on a Sunday", async () => {
    const cookie = await atIndiaGate(await withLife());
    // 4 March 2027 on the World Clock is a Thursday.
    const before = await mood(cookie);
    const res = await call(cookie, "POST", "/shop/buy", cart);
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ ate: true, moodLift: TREAT_MOOD["india-gate"].everyday });
    expect(await mood(cookie)).toBe(before + TREAT_MOOD["india-gate"].everyday);
    const again = await call(cookie, "POST", "/shop/buy", { ...cart, itemId: "ts-cone" });
    expect(((await again.json()) as { moodLift?: number }).moodLift).toBeUndefined();

    now = gameToReal({ year: 2027, month: 3, day: 7, hour: 17, minute: 0 });
    const sunday = await call(cookie, "POST", "/shop/buy", cart);
    expect(await sunday.json()).toMatchObject({ moodLift: TREAT_MOOD["india-gate"].sunday });
  });

  it("is just an ice cream anywhere else", async () => {
    const cookie = await withLife();
    const res = await call(cookie, "POST", "/shop/buy", cart);
    expect(res.status).toBe(201);
    expect(((await res.json()) as { moodLift?: number }).moodLift).toBeUndefined();
  });
});
