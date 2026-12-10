import { beforeEach, describe, expect, it } from "vitest";
import { START_OVER_PHRASE } from "../../shared/life";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { playerLocations } from "../db/schema";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
const START = Date.UTC(2027, 2, 4, 6);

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

async function signIn(): Promise<string> {
  const res = await call(null, "POST", "/auth/dev-login", { name: "Asha" });
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  return header.split(";")[0] ?? "";
}

/** A signed-in Player with a fresh Life in Laxmi Nagar (₹12,000 in the bank). */
async function withLife(): Promise<string> {
  const cookie = await signIn();
  const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "laxmi-nagar" };
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  return cookie;
}

const cyberCity = { kind: "hub", id: "cyber-city" };

describe("/api/location and /api/travel", () => {
  it("needs a signed-in Player with a Life", async () => {
    expect((await call(null, "GET", "/location")).status).toBe(401);
    expect((await call(null, "POST", "/travel", { to: cyberCity })).status).toBe(401);
    const cookie = await signIn();
    expect((await call(cookie, "GET", "/location")).status).toBe(404);
    expect((await call(cookie, "POST", "/travel", { to: cyberCity })).status).toBe(404);
  });

  it("starts a Life at Home", async () => {
    const cookie = await withLife();
    expect(await (await call(cookie, "GET", "/location")).json()).toEqual({
      place: { kind: "home" },
      trip: null,
      now: START,
    });
  });

  it("travels by metro: pays the fare, is in transit, then arrives", async () => {
    const cookie = await withLife();
    const res = await call(cookie, "POST", "/travel", { to: cyberCity });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      trip: { fare: number; departsAt: number; arrivesAt: number };
      bankBalance: number;
      minutes: number;
    };
    expect(body.trip.fare).toBeGreaterThan(0);
    expect(body.trip.departsAt).toBe(START);
    expect(body.trip.arrivesAt).toBeGreaterThan(START);
    expect(body.bankBalance).toBe(12000 - body.trip.fare);

    const life = (await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number };
    expect(life.bankBalance).toBe(12000 - body.trip.fare);

    now = body.trip.arrivesAt - 1;
    const moving = (await (await call(cookie, "GET", "/location")).json()) as { trip: unknown; place: unknown };
    expect(moving.place).toEqual(cyberCity);
    expect(moving.trip).toMatchObject({ from: { kind: "home" }, to: cyberCity });
    expect((await call(cookie, "POST", "/travel", { to: { kind: "home" } })).status).toBe(409);

    now = body.trip.arrivesAt;
    expect(await (await call(cookie, "GET", "/location")).json()).toEqual({ place: cyberCity, trip: null, now });

    // And home again from the office.
    const back = await call(cookie, "POST", "/travel", { to: { kind: "home" } });
    expect(back.status).toBe(201);
    expect(await back.json()).toMatchObject({ trip: { from: cyberCity, to: { kind: "home" } } });
  });

  it("refuses bad, unknown and pointless destinations", async () => {
    const cookie = await withLife();
    expect((await call(cookie, "POST", "/travel", { to: { kind: "moon" } })).status).toBe(400);
    const unknown = await call(cookie, "POST", "/travel", { to: { kind: "station", id: "atlantis" } });
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toEqual({ error: "unknown_place" });
    const stay = await call(cookie, "POST", "/travel", { to: { kind: "home" } });
    expect(await stay.json()).toEqual({ error: "same_place" });
  });

  it("refuses a trip the Player cannot pay for and charges nothing", async () => {
    const cookie = await withLife();
    await db.run("update lives set bank_balance = 5");
    const res = await call(cookie, "POST", "/travel", { to: cyberCity });
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ error: "insufficient_funds" });
    const life = (await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number };
    expect(life.bankBalance).toBe(5);
    expect(await (await call(cookie, "GET", "/location")).json()).toMatchObject({
      trip: null,
      place: { kind: "home" },
    });
  });

  it("lets only one of two simultaneous trips pay and start", async () => {
    const cookie = await withLife();
    const [a, b] = await Promise.all([
      call(cookie, "POST", "/travel", { to: cyberCity }),
      call(cookie, "POST", "/travel", { to: cyberCity }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const won = (await (a.status === 201 ? a : b).json()) as { trip: { fare: number } };
    const life = (await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number };
    expect(life.bankBalance).toBe(12000 - won.trip.fare);
    const rows = await db.select().from(playerLocations);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.fare).toBe(won.trip.fare);
  });

  it("answers 402 when a simultaneous spend leaves too little for the fare", async () => {
    const cookie = await withLife();
    // Enough for one fare, not two: the second request must not overdraw.
    await db.run("update lives set bank_balance = 100");
    const [a, b] = await Promise.all([
      call(cookie, "POST", "/travel", { to: cyberCity }),
      call(cookie, "POST", "/travel", { to: cyberCity }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses[0]).toBe(201);
    expect([402, 409]).toContain(statuses[1]);
    const life = (await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number };
    expect(life.bankBalance).toBeGreaterThanOrEqual(0);
  });

  it("sends the Player Home when they start over", async () => {
    const cookie = await withLife();
    await call(cookie, "POST", "/travel", { to: cyberCity });
    await call(cookie, "DELETE", "/life", { confirm: START_OVER_PHRASE });
    await withLifeFor(cookie);
    expect(await (await call(cookie, "GET", "/location")).json()).toMatchObject({
      place: { kind: "home" },
      trip: null,
    });
  });
});

async function withLifeFor(cookie: string) {
  const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "laxmi-nagar" };
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
}
