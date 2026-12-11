import { beforeEach, describe, expect, it } from "vitest";
import { addGameMinutes, gameToReal } from "../../shared/clock";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const env = { DEV_LOGIN: "1" } as unknown as Env;
const START = gameToReal({ year: 2027, month: 3, day: 3, hour: 10, minute: 0 });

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
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
}

/** A signed-in Player at Lajpat Nagar metro station, where route 423 stops. */
async function atLajpatNagar(): Promise<string> {
  const res = await call(null, "POST", "/auth/dev-login", { name: "Asha" });
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "lajpat-nagar" };
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  expect((await call(cookie, "POST", "/travel", { to: { kind: "station", id: "lajpat-nagar" } })).status).toBe(201);
  now = addGameMinutes(now, 15);
  return cookie;
}

async function bank(cookie: string): Promise<number> {
  return ((await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number }).bankBalance;
}

describe("buses", () => {
  it("sells a conductor's ticket and rides to a stop on the route", async () => {
    const cookie = await atLajpatNagar();
    const before = await bank(cookie);
    const res = await call(cookie, "POST", "/transit/bus", { route: "423", to: { kind: "hub", id: "ito" } });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      bus: { fare: number; waitMinutes: number; rideMinutes: number };
      trip: { arrivesAt: number };
    };
    expect(body.bus.fare).toBeGreaterThanOrEqual(5);
    expect(body.bus.fare).toBeLessThanOrEqual(25);
    expect(body.trip.arrivesAt).toBe(addGameMinutes(now, body.bus.waitMinutes + body.bus.rideMinutes));
    expect(await bank(cookie)).toBe(before - body.bus.fare);
    // Already on the bus.
    expect((await call(cookie, "POST", "/transit/bus", { route: "423", to: { kind: "hub", id: "ito" } })).status).toBe(
      409,
    );
  });

  it("refuses stops the route does not serve, and a stale fare", async () => {
    const cookie = await atLajpatNagar();
    expect((await call(cookie, "POST", "/transit/bus", { route: "534", to: { kind: "hub", id: "ito" } })).status).toBe(
      400,
    );
    const stale = await call(cookie, "POST", "/transit/bus", { route: "423", to: { kind: "hub", id: "ito" }, fare: 1 });
    expect(stale.status).toBe(409);
  });

  it("runs no buses in the small hours", async () => {
    const cookie = await atLajpatNagar();
    now = gameToReal({ year: 2027, month: 3, day: 4, hour: 2, minute: 0 });
    const res = await call(cookie, "POST", "/transit/bus", { route: "423", to: { kind: "hub", id: "ito" } });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "no_bus" });
  });
});

describe("e-rickshaws", () => {
  it("take a seat to a nearby place for ₹10-30", async () => {
    const cookie = await atLajpatNagar();
    const before = await bank(cookie);
    const res = await call(cookie, "POST", "/transit/erickshaw", { to: { kind: "home" } });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { quote: { fare: number } };
    expect([10, 20, 30]).toContain(body.quote.fare);
    expect(await bank(cookie)).toBe(before - body.quote.fare);
  });

  it("do not go far", async () => {
    const cookie = await atLajpatNagar();
    const res = await call(cookie, "POST", "/transit/erickshaw", { to: { kind: "hub", id: "cyber-city" } });
    expect(res.status).toBe(400);
  });
});
