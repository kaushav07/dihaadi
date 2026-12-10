import { beforeEach, describe, expect, it } from "vitest";
import { gameToReal } from "../../shared/clock";
import type { RideQuote } from "../../shared/ride";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
/** 14:00 on the World Clock. */
const AFTERNOON = gameToReal({ year: 2027, month: 4, day: 8, hour: 14, minute: 0 });
/** 01:00, when autos charge the night rate. */
const NIGHT = gameToReal({ year: 2027, month: 4, day: 8, hour: 1, minute: 0 });

let db: Db;
let app: ReturnType<typeof createApp>;
let now: number;

beforeEach(() => {
  db = createTestDb();
  now = AFTERNOON;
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

/** A signed-in Player at Home in Laxmi Nagar with ₹12,000. */
async function withLife(): Promise<string> {
  const res = await call(null, "POST", "/auth/dev-login", { name: "Asha" });
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "laxmi-nagar" };
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  return cookie;
}

const laxmiNagar = { kind: "station", id: "laxmi-nagar" };
const rajivChowk = { kind: "station", id: "rajiv-chowk" };
const cyberCity = { kind: "hub", id: "cyber-city" };

async function quote(cookie: string, body: object): Promise<RideQuote> {
  const res = await call(cookie, "POST", "/ride/quote", body);
  expect(res.status).toBe(200);
  return ((await res.json()) as { quote: RideQuote }).quote;
}

async function balance(cookie: string): Promise<number> {
  return ((await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number }).bankBalance;
}

/** The first driver at the stand whose quote after `haggles` haggles has this outcome. */
async function driverWho(cookie: string, outcome: RideQuote["outcome"], haggles: number): Promise<number> {
  for (let driver = 0; driver <= 15; driver++) {
    const q = await quote(cookie, { to: laxmiNagar, mode: "auto", driver, haggles });
    if (q.outcome === outcome) return driver;
  }
  throw new Error(`nobody at the stand said ${outcome}`);
}

describe("/api/ride", () => {
  it("needs a signed-in Player with a Life", async () => {
    expect((await call(null, "POST", "/ride/quote", { to: laxmiNagar, mode: "auto" })).status).toBe(401);
    expect((await call(null, "POST", "/ride", { to: laxmiNagar, mode: "auto", fare: 50 })).status).toBe(401);
  });

  it("quotes the same fare every time for the same driver", async () => {
    const cookie = await withLife();
    const a = await quote(cookie, { to: laxmiNagar, mode: "auto", driver: 3 });
    const b = await quote(cookie, { to: laxmiNagar, mode: "auto", driver: 3 });
    expect(a).toEqual(b);
    expect(a.outcome).toBe("ask");
    expect(a.fare).toBeGreaterThan(a.meter);
    expect(a.night).toBe(false);
  });

  it("rides an auto: pays the haggled fare and is on the road until arrival", async () => {
    const cookie = await withLife();
    const driver = await driverWho(cookie, "agreed", 1);
    const ask = await quote(cookie, { to: laxmiNagar, mode: "auto", driver });
    const deal = await quote(cookie, { to: laxmiNagar, mode: "auto", driver, haggles: 1 });
    expect(deal.fare).toBeLessThan(ask.fare);

    const ride = { to: laxmiNagar, mode: "auto", driver, haggles: 1, fare: deal.fare };
    const res = await call(cookie, "POST", "/ride", ride);
    expect(res.status).toBe(201);
    const body = (await res.json()) as { trip: { arrivesAt: number; fare: number }; bankBalance: number };
    expect(body.trip.fare).toBe(deal.fare);
    expect(body.bankBalance).toBe(12000 - deal.fare);
    expect(await balance(cookie)).toBe(12000 - deal.fare);

    now = body.trip.arrivesAt - 1;
    expect((await call(cookie, "POST", "/ride/quote", { to: cyberCity, mode: "ubar" })).status).toBe(409);
    now = body.trip.arrivesAt;
    expect(await (await call(cookie, "GET", "/location")).json()).toMatchObject({ place: laxmiNagar, trip: null });
  });

  it("charges only the fare it works out itself", async () => {
    const cookie = await withLife();
    const q = await quote(cookie, { to: laxmiNagar, mode: "auto", driver: 1 });
    const res = await call(cookie, "POST", "/ride", { to: laxmiNagar, mode: "auto", driver: 1, fare: 1 });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "fare_changed", quote: { fare: q.fare } });
    expect(await balance(cookie)).toBe(12000);
  });

  it("will not ride with a driver who refused", async () => {
    const cookie = await withLife();
    const driver = await driverWho(cookie, "refused", 2);
    const res = await call(cookie, "POST", "/ride", { to: laxmiNagar, mode: "auto", driver, haggles: 2, fare: 0 });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "driver_refused" });
    expect(await balance(cookie)).toBe(12000);
  });

  it("charges dedh guna at night", async () => {
    const cookie = await withLife();
    const day = await quote(cookie, { to: laxmiNagar, mode: "auto", driver: 2 });
    now = NIGHT;
    const night = await quote(cookie, { to: laxmiNagar, mode: "auto", driver: 2 });
    expect(night.night).toBe(true);
    expect(night.meter).toBeGreaterThan(day.meter);
  });

  it("books a Ubar further than an auto will go, at a fixed price", async () => {
    const cookie = await withLife();
    const far = await call(cookie, "POST", "/ride/quote", { to: cyberCity, mode: "auto" });
    expect(far.status).toBe(400);
    expect(await far.json()).toEqual({ error: "too_far" });
    const q = await quote(cookie, { to: rajivChowk, mode: "ubar", haggles: 2 });
    expect(q.haggles).toBe(0);
    expect(q.fare).toBe(q.meter);
    const res = await call(cookie, "POST", "/ride", { to: rajivChowk, mode: "ubar", fare: q.fare });
    expect(res.status).toBe(201);
  });

  it("refuses bad destinations and empty wallets", async () => {
    const cookie = await withLife();
    expect((await call(cookie, "POST", "/ride/quote", { to: { kind: "home" }, mode: "auto" })).status).toBe(400);
    const atlantis = { to: { kind: "station", id: "atlantis" }, mode: "auto" };
    expect((await call(cookie, "POST", "/ride/quote", atlantis)).status).toBe(400);
    expect((await call(cookie, "POST", "/ride/quote", { to: laxmiNagar, mode: "rocket" })).status).toBe(400);
    const q = await quote(cookie, { to: laxmiNagar, mode: "auto" });
    await db.run("update lives set bank_balance = 5");
    const res = await call(cookie, "POST", "/ride", { to: laxmiNagar, mode: "auto", fare: q.fare });
    expect(res.status).toBe(402);
    expect(await balance(cookie)).toBe(5);
  });
});
