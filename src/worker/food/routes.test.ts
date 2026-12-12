import { beforeEach, describe, expect, it } from "vitest";
import { START_OVER_PHRASE } from "../../shared/life";
import { BAG_LIMIT } from "../../shared/shop";
import { zwiggyItem } from "../../shared/zwiggy";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { foodOrders } from "../db/schema";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
const START = Date.UTC(2027, 2, 4, 6);
const MOMOS = zwiggyItem("momos")?.price ?? 0;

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

/** A signed-in Player with ₹12,000. */
async function withLife(): Promise<string> {
  const res = await call(null, "POST", "/auth/dev-login", { name: "Asha" });
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  return cookie;
}

async function balance(cookie: string): Promise<number> {
  return ((await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number }).bankBalance;
}

describe("/api/food", () => {
  it("needs a signed-in Player", async () => {
    expect((await call(null, "GET", "/food/order")).status).toBe(401);
    expect((await call(null, "POST", "/food/order", { itemId: "momos" })).status).toBe(401);
  });

  it("has no order at first", async () => {
    const cookie = await withLife();
    expect(await (await call(cookie, "GET", "/food/order")).json()).toEqual({ order: null, delivered: false, now });
  });

  it("orders, pays the menu price, and delivers on the World Clock", async () => {
    const cookie = await withLife();
    const res = await call(cookie, "POST", "/food/order", { itemId: "momos", price: 1 });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { order: { price: number; deliversAt: number }; bankBalance: number };
    expect(body.order.price).toBe(MOMOS);
    expect(body.bankBalance).toBe(12000 - MOMOS);
    expect(await balance(cookie)).toBe(12000 - MOMOS);

    now = body.order.deliversAt - 1;
    expect(await (await call(cookie, "GET", "/food/order")).json()).toMatchObject({ delivered: false });
    const again = await call(cookie, "POST", "/food/order", { itemId: "maggi" });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: "order_on_the_way" });

    now = body.order.deliversAt;
    expect(await (await call(cookie, "GET", "/food/order")).json()).toMatchObject({ delivered: true });
    expect((await call(cookie, "POST", "/food/order", { itemId: "maggi" })).status).toBe(201);
    expect(await db.select().from(foodOrders)).toHaveLength(1);
  });

  it("refuses unknown dishes and empty wallets", async () => {
    const cookie = await withLife();
    expect((await call(cookie, "POST", "/food/order", { itemId: "caviar" })).status).toBe(400);
    expect((await call(cookie, "POST", "/food/order", {})).status).toBe(400);
    await db.run("update lives set bank_balance = 5");
    expect((await call(cookie, "POST", "/food/order", { itemId: "momos" })).status).toBe(402);
    expect(await balance(cookie)).toBe(5);
  });

  it("refuses a dish the full Jhola has no room for, and takes nothing for it", async () => {
    const cookie = await withLife();
    const fill = async (n: number) => {
      for (let i = 0; i < n; i++)
        await db.run(`insert into player_items (id, player_id, item_id, source, available_at)
          select 'item${i}', player_id, 'kirana:parle-g', 'kirana', 0 from lives`);
    };
    await fill(BAG_LIMIT - 1);
    // One slot left: the dish fits.
    const first = await call(cookie, "POST", "/food/order", { itemId: "momos" });
    expect(first.status).toBe(201);
    now = ((await first.json()) as { order: { deliversAt: number } }).order.deliversAt;
    const full = await call(cookie, "POST", "/food/order", { itemId: "maggi" });
    expect(full.status).toBe(409);
    expect(await full.json()).toEqual({ error: "bag_full", limit: BAG_LIMIT });
    expect(await balance(cookie)).toBe(12000 - MOMOS);
  });

  it("lets only one of two simultaneous orders pay", async () => {
    const cookie = await withLife();
    const [a, b] = await Promise.all([
      call(cookie, "POST", "/food/order", { itemId: "momos" }),
      call(cookie, "POST", "/food/order", { itemId: "momos" }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await balance(cookie)).toBe(12000 - MOMOS);
  });

  it("forgets the order when the Life starts over", async () => {
    const cookie = await withLife();
    await call(cookie, "POST", "/food/order", { itemId: "momos" });
    await call(cookie, "DELETE", "/life", { confirm: START_OVER_PHRASE });
    expect(await db.select().from(foodOrders)).toHaveLength(0);
  });
});
