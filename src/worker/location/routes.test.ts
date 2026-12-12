import { beforeEach, describe, expect, it } from "vitest";
import { START_OVER_PHRASE } from "../../shared/life";
import { arrivalTime } from "../../shared/travel";
import { walkMinutes } from "../../shared/walks";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { lives, playerLocations } from "../db/schema";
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
/** Laxmi Nagar's own metro station, a short walk from Home. */
const station = { kind: "station", id: "laxmi-nagar" };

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

  it("walks to the nearby station for free, is on the way, then arrives", async () => {
    const cookie = await withLife();
    const res = await call(cookie, "POST", "/travel", { to: station });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      trip: { fare: number; departsAt: number; arrivesAt: number };
      bankBalance: number;
    };
    expect(body.trip.fare).toBe(0);
    expect(body.trip.departsAt).toBe(START);
    expect(body.trip.arrivesAt).toBeGreaterThan(START);
    expect(body.bankBalance).toBe(12000);

    now = body.trip.arrivesAt - 1;
    const moving = (await (await call(cookie, "GET", "/location")).json()) as { trip: unknown; place: unknown };
    expect(moving.place).toEqual(station);
    expect(moving.trip).toMatchObject({ from: { kind: "home" }, to: station });
    expect((await call(cookie, "POST", "/travel", { to: { kind: "home" } })).status).toBe(409);

    now = body.trip.arrivesAt;
    expect(await (await call(cookie, "GET", "/location")).json()).toEqual({ place: station, trip: null, now });

    // And home again.
    const back = await call(cookie, "POST", "/travel", { to: { kind: "home" } });
    expect(back.status).toBe(201);
    expect(await back.json()).toMatchObject({ trip: { from: station, to: { kind: "home" } } });
  });

  it("sends metro journeys through a station instead", async () => {
    const cookie = await withLife();
    const res = await call(cookie, "POST", "/travel", { to: cyberCity });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "take_the_metro" });
    expect((await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number }).toMatchObject({
      bankBalance: 12000,
    });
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

  it("lets only one of two simultaneous trips start", async () => {
    const cookie = await withLife();
    const [a, b] = await Promise.all([
      call(cookie, "POST", "/travel", { to: station }),
      call(cookie, "POST", "/travel", { to: station }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const won = (await (a.status === 201 ? a : b).json()) as { trip: { fare: number } };
    const life = (await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number };
    expect(life.bankBalance).toBe(12000 - won.trip.fare);
    const rows = await db.select().from(playerLocations);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.fare).toBe(won.trip.fare);
  });

  it("sends the Player Home when they start over", async () => {
    const cookie = await withLife();
    await call(cookie, "POST", "/travel", { to: station });
    await call(cookie, "DELETE", "/life", { confirm: START_OVER_PHRASE });
    await withLifeFor(cookie);
    expect(await (await call(cookie, "GET", "/location")).json()).toMatchObject({
      place: { kind: "home" },
      trip: null,
    });
  });
});

async function withLifeFor(cookie: string, areaId = "laxmi-nagar") {
  const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId };
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
}

describe("walking to the street next door", () => {
  const defenceColony = { kind: "area", id: "defence-colony" };
  const southEx = { kind: "station", id: "south-extension" };
  type Walked = { place: unknown; trip: { fare: number; arrivesAt: number }; minutes: number; bankBalance: number };

  async function inLajpatNagar(): Promise<string> {
    const cookie = await signIn();
    await withLifeFor(cookie, "lajpat-nagar");
    return cookie;
  }

  it("walks from Home in Lajpat Nagar into Defence Colony, free, in the real walk's minutes", async () => {
    const cookie = await inLajpatNagar();
    const res = await call(cookie, "POST", "/travel", { to: defenceColony, mode: "walk" });
    expect(res.status).toBe(201);
    const body = (await res.json()) as Walked;
    expect(body.place).toEqual(defenceColony);
    expect(body.trip.fare).toBe(0);
    expect(body.bankBalance).toBe(12000);
    expect(body.minutes).toBe(walkMinutes(1500));
    expect(body.trip.arrivesAt).toBe(arrivalTime(START, walkMinutes(1500)));

    now = body.trip.arrivesAt;
    expect(await (await call(cookie, "GET", "/location")).json()).toEqual({ place: defenceColony, trip: null, now });

    // On to South Ex, then back the way they came, which is Home.
    const on = await call(cookie, "POST", "/travel", { to: southEx, mode: "walk" });
    expect(on.status).toBe(201);
    now = ((await on.json()) as Walked).trip.arrivesAt;
    const back = await call(cookie, "POST", "/travel", { to: defenceColony, mode: "walk" });
    now = ((await back.json()) as Walked).trip.arrivesAt;
    const home = await call(cookie, "POST", "/travel", { to: { kind: "area", id: "lajpat-nagar" }, mode: "walk" });
    expect(home.status).toBe(201);
    expect(((await home.json()) as Walked).place).toEqual({ kind: "home" });
  });

  it("only walks to a street that is really next door", async () => {
    const cookie = await inLajpatNagar();
    const far = await call(cookie, "POST", "/travel", { to: southEx, mode: "walk" });
    expect(far.status).toBe(400);
    expect(await far.json()).toEqual({ error: "not_next_door" });
    const self = await call(cookie, "POST", "/travel", { to: { kind: "area", id: "lajpat-nagar" }, mode: "walk" });
    expect(await self.json()).toEqual({ error: "same_place" });
  });

  it("will not walk off mid-trip", async () => {
    const cookie = await inLajpatNagar();
    expect((await call(cookie, "POST", "/travel", { to: defenceColony, mode: "walk" })).status).toBe(201);
    const again = await call(cookie, "POST", "/travel", { to: defenceColony, mode: "walk" });
    expect(again.status).toBe(409);
  });

  it("walks out of an Area's street to its own station the usual way", async () => {
    const cookie = await inLajpatNagar();
    now = ((await (await call(cookie, "POST", "/travel", { to: defenceColony, mode: "walk" })).json()) as Walked).trip
      .arrivesAt;
    const res = await call(cookie, "POST", "/travel", { to: { kind: "station", id: "jangpura" } });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ trip: { from: defenceColony, fare: 0 } });
  });

  it("walks even when broke, and leaves no fare note behind", async () => {
    const cookie = await inLajpatNagar();
    await db.update(lives).set({ bankBalance: -40 });
    const res = await call(cookie, "POST", "/travel", { to: defenceColony, mode: "walk" });
    expect(res.status).toBe(201);
    const row = await db.select({ note: lives.txnNote, balance: lives.bankBalance }).from(lives).get();
    expect(row).toEqual({ note: null, balance: -40 });
  });

  it("refuses an unknown mode", async () => {
    const cookie = await inLajpatNagar();
    expect((await call(cookie, "POST", "/travel", { to: defenceColony, mode: "fly" })).status).toBe(400);
  });
});
