import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { gameToReal, REAL_DAY_MS } from "../../shared/clock";
import { companies } from "../../shared/companies";
import { shopItem } from "../../shared/shop";
import { zwiggyItem } from "../../shared/zwiggy";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { foodOrders, jobs, lives, playerItems } from "../db/schema";
import { createTestDb } from "../db/test-db";
import type { EconomyView } from "./view";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
/** 14:00 on the World Clock: the chai stall is open. */
const START = gameToReal({ year: 2027, month: 3, day: 4, hour: 14, minute: 0 });
const CHAI = shopItem("cutting-chai")?.price ?? 0;
const MOMOS = zwiggyItem("momos")?.price ?? 0;
const MOMOS_NAME = zwiggyItem("momos")?.name;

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

const balance = async () => (await db.select().from(lives).where(eq(lives.playerId, "p1")).get())?.bankBalance ?? 0;
const view = async (cookie: string) => (await (await call(cookie, "GET", "/economy")).json()) as EconomyView;
type Txn = { amount: number; note: string; card: boolean; balanceAfter: number };
const upi = async (cookie: string) =>
  ((await (await call(cookie, "GET", "/economy/upi")).json()) as { txns: Txn[] }).txns;

/** A Player at Home in Laxmi Nagar with ₹5,000, a Job and (unless `card` is false) an Udhaar card. */
async function player(card = true): Promise<string> {
  const res = await call(null, "POST", "/auth/dev-login", { name: "Asha" });
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "laxmi-nagar" };
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  await call(cookie, "GET", "/economy");
  await db.update(lives).set({ bankBalance: 5_000, txnNote: "Test top-up" }).where(eq(lives.playerId, "p1"));
  await db.insert(jobs).values({
    playerId: "p1",
    companyId: "infosus",
    roleId: "software-engineer",
    level: "junior",
    title: "Systems Engineer",
    ctc: 400_000,
    workSchedule: companies.find((c) => c.id === "infosus")?.workSchedule as never,
    startedAt: new Date(now),
    startedGameDate: "2027-03-04",
  });
  if (card) expect((await call(cookie, "POST", "/economy/card/apply", {})).status).toBe(201);
  return cookie;
}

describe("paying by Udhaar card", () => {
  it("pays at a street counter on the card: the bank balance stays, the card and UPI history show it", async () => {
    const cookie = await player();
    const res = await call(cookie, "POST", "/shop/buy", { shop: "street:chai", itemId: "cutting-chai", pay: "card" });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { bankBalance: number; paidBy: string }).paidBy).toBe("card");
    expect(await balance()).toBe(5_000);
    const card = (await view(cookie)).card;
    expect(card?.unbilled).toBe(CHAI);
    expect(card?.spends?.at(-1)).toMatchObject({ amount: CHAI });
    const [last] = await upi(cookie);
    expect(last).toMatchObject({ amount: -CHAI, card: true, balanceAfter: 5_000 });
    expect(last?.note).toMatch(/^Udhaar card: /);
  });

  it("still pays by UPI by default, and those rows are not card rows", async () => {
    const cookie = await player();
    expect((await call(cookie, "POST", "/shop/buy", { shop: "street:chai", itemId: "cutting-chai" })).status).toBe(201);
    expect(await balance()).toBe(5_000 - CHAI);
    expect((await view(cookie)).card?.unbilled).toBe(0);
    expect((await upi(cookie))[0]).toMatchObject({ amount: -CHAI, card: false });
  });

  it("orders Zwiggy on the card, the dish in the bag as usual", async () => {
    const cookie = await player();
    const res = await call(cookie, "POST", "/food/order", { itemId: "momos", pay: "card" });
    expect(res.status).toBe(201);
    expect(await balance()).toBe(5_000);
    expect(await db.select().from(foodOrders)).toHaveLength(1);
    expect((await db.select().from(playerItems)).map((i) => i.itemId)).toEqual(["zwiggy:momos"]);
    expect((await view(cookie)).card?.unbilled).toBe(MOMOS);
    expect((await upi(cookie))[0]).toMatchObject({
      amount: -MOMOS,
      card: true,
      note: `Udhaar card: Zwiggy: ${MOMOS_NAME}`,
    });
  });

  it("works with an empty bank balance, as long as the limit covers it", async () => {
    const cookie = await player();
    await db.update(lives).set({ bankBalance: 0 }).where(eq(lives.playerId, "p1"));
    expect((await call(cookie, "POST", "/food/order", { itemId: "momos" })).status).toBe(402);
    expect((await call(cookie, "POST", "/food/order", { itemId: "momos", pay: "card" })).status).toBe(201);
  });

  it("refuses without a card, or beyond the limit, and writes nothing", async () => {
    const cookie = await player(false);
    const none = await call(cookie, "POST", "/food/order", { itemId: "momos", pay: "card" });
    expect(none.status).toBe(409);
    expect(((await none.json()) as { error: string }).error).toBe("no_card");
    expect((await call(cookie, "POST", "/economy/card/apply", {})).status).toBe(201);
    // Spend the whole limit on a big buy first.
    const limit = (await view(cookie)).card?.available ?? 0;
    const { economyStore } = await import("./store");
    const loaded = await economyStore(db).load("p1");
    const full = { ...loaded.state, card: loaded.state.card && { ...loaded.state.card, unbilled: limit } };
    await economyStore(db).commit("p1", loaded.rev, full, []);
    const over = await call(cookie, "POST", "/food/order", { itemId: "momos", pay: "card" });
    expect(over.status).toBe(402);
    expect(((await over.json()) as { error: string }).error).toBe("over_limit");
    expect(await db.select().from(foodOrders)).toHaveLength(0);
    expect((await upi(cookie)).filter((t) => t.card)).toHaveLength(0);
  });

  it("puts this month's card spends on the next statement", async () => {
    const cookie = await player();
    await call(cookie, "POST", "/food/order", { itemId: "momos", pay: "card" });
    now += REAL_DAY_MS;
    const card = (await view(cookie)).card;
    expect(card?.billed).toBe(MOMOS);
    expect(card?.lastSpends).toEqual([{ label: `Zwiggy: ${MOMOS_NAME}`, amount: MOMOS, month: "2027-03" }]);
    expect(card?.spends).toEqual([]);
  });

  it("logs a Ghar store buy on the card in the UPI history too", async () => {
    const cookie = await player();
    await db.update(lives).set({ bankBalance: 100_000 }).where(eq(lives.playerId, "p1"));
    expect((await call(cookie, "POST", "/economy/buy", { itemId: "ro", pay: "card" })).status).toBe(201);
    const [last] = await upi(cookie);
    expect(last?.card).toBe(true);
    expect(last?.note).toMatch(/^Udhaar card: RO/);
  });
});
