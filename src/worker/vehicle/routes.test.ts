import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { addGameMinutes, gameToReal, realToGame } from "../../shared/clock";
import { fillUp, listingsFor, listingWeek, MODELS, tankMilli, VALIDITY_DAYS } from "../../shared/vehicle";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { challans, lives, vehicles } from "../db/schema";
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

/** A signed-in Player at home in Laxmi Nagar with ₹5 lakh in the bank. */
async function rich(): Promise<{ cookie: string; playerId: string }> {
  const res = await call(null, "POST", "/auth/dev-login", { name: "Asha" });
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "laxmi-nagar" };
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  const row = await db.select().from(lives).get();
  if (!row) throw new Error("no life");
  await db.update(lives).set({ bankBalance: 500000 }).where(eq(lives.playerId, row.playerId));
  return { cookie, playerId: row.playerId };
}

async function bank(cookie: string): Promise<number> {
  return ((await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number }).bankBalance;
}

const listings = () => listingsFor(listingWeek(realToGame(now)));

async function buy(cookie: string, model: string) {
  const listing = listings().find((l) => l.model === model);
  if (!listing) throw new Error(`no ${model}`);
  const res = await call(cookie, "POST", "/vehicle/buy", { listingId: listing.id });
  expect(res.status).toBe(201);
  return listing;
}

describe("buying a vehicle", () => {
  it("lists this week's OldX ads and sells one, once", async () => {
    const { cookie } = await rich();
    const view = (await (await call(cookie, "GET", "/vehicle")).json()) as { vehicle: null; listings: unknown[] };
    expect(view.vehicle).toBeNull();
    expect(view.listings).toHaveLength(6);
    const listing = await buy(cookie, "activa");
    expect(await bank(cookie)).toBe(500000 - listing.price);
    const again = await call(cookie, "POST", "/vehicle/buy", { listingId: listing.id });
    expect(again.status).toBe(409);
    expect((await call(cookie, "POST", "/vehicle/buy", { listingId: "1999-1-0-0" })).status).toBe(404);
  });

  it("cannot be bought without the money", async () => {
    const { cookie, playerId } = await rich();
    await db.update(lives).set({ bankBalance: 100 }).where(eq(lives.playerId, playerId));
    const listing = listings()[0];
    const res = await call(cookie, "POST", "/vehicle/buy", { listingId: listing?.id });
    expect(res.status).toBe(402);
    expect(await db.select().from(vehicles).all()).toHaveLength(0);
  });
});

describe("running a vehicle", () => {
  it("fills the tank at Delhi prices", async () => {
    const { cookie } = await rich();
    const listing = await buy(cookie, "splendor");
    const before = await bank(cookie);
    const res = await call(cookie, "POST", "/vehicle/fuel", { full: true });
    expect(res.status).toBe(201);
    const expected = fillUp("splendor", listing.fuel, "delhi");
    expect(await res.json()).toMatchObject({ rupees: expected.rupees, vehicle: { fuel: tankMilli("splendor") } });
    expect(await bank(cookie)).toBe(before - expected.rupees);
    expect((await call(cookie, "POST", "/vehicle/fuel", { full: true })).status).toBe(409);
  });

  it("renews the PUC and insurance, and sells a helmet once", async () => {
    const { cookie } = await rich();
    await buy(cookie, "activa");
    const before = await bank(cookie);
    const puc = await call(cookie, "POST", "/vehicle/puc");
    expect(puc.status).toBe(201);
    const body = (await puc.json()) as { vehicle: { pucUntil: number } };
    expect(body.vehicle.pucUntil).toBeGreaterThan(now);
    expect((await call(cookie, "POST", "/vehicle/insurance")).status).toBe(201);
    expect((await call(cookie, "POST", "/vehicle/helmet")).status).toBe(201);
    expect((await call(cookie, "POST", "/vehicle/helmet")).status).toBe(409);
    expect(await bank(cookie)).toBe(before - MODELS.activa.puc - MODELS.activa.insurance - 899);
  });

  it("dates a renewed PUC from the test, not from the old certificate", async () => {
    const { cookie } = await rich();
    await buy(cookie, "activa");
    const first = (await (await call(cookie, "POST", "/vehicle/puc")).json()) as { vehicle: { pucUntil: number } };
    const again = (await (await call(cookie, "POST", "/vehicle/puc")).json()) as { vehicle: { pucUntil: number } };
    expect(again.vehicle.pucUntil).toBe(first.vehicle.pucUntil);
    expect(again.vehicle.pucUntil).toBe(addGameMinutes(now, VALIDITY_DAYS.puc * 24 * 60));
  });

  it("drives across town: burns fuel, pays the lot, arrives later", async () => {
    const { cookie } = await rich();
    await buy(cookie, "activa");
    await call(cookie, "POST", "/vehicle/fuel", { full: true });
    const before = await bank(cookie);
    const res = await call(cookie, "POST", "/vehicle/drive", { to: { kind: "hub", id: "ito" }, parking: "lot" });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      fuelUsed: number;
      challans: { amount: number }[];
      trip: { arrivesAt: number };
    };
    expect(body.fuelUsed).toBeGreaterThan(0);
    expect(body.trip.arrivesAt).toBeGreaterThan(now);
    expect(await bank(cookie)).toBe(before - MODELS.activa.parking);
    const after = (await db.select().from(vehicles).get())?.fuel;
    expect(after).toBe(tankMilli("activa") - body.fuelUsed);
    expect(await db.select().from(challans).all()).toHaveLength(body.challans.length);
    const again = await call(cookie, "POST", "/vehicle/drive", { to: { kind: "home" }, parking: "lot" });
    expect(again.status).toBe(409);
  });

  it("will not start on an empty tank", async () => {
    const { cookie, playerId } = await rich();
    await buy(cookie, "alto");
    await db.update(vehicles).set({ fuel: 0 }).where(eq(vehicles.playerId, playerId));
    const res = await call(cookie, "POST", "/vehicle/drive", { to: { kind: "hub", id: "ito" }, parking: "street" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "low_fuel" });
  });

  it("files challans for a reckless rider, and takes payment on the phone", async () => {
    const { cookie } = await rich();
    await buy(cookie, "activa");
    await call(cookie, "POST", "/vehicle/fuel", { full: true });
    // No helmet, street parking: over a few drives the challans come.
    const places = [
      { kind: "hub", id: "ito" },
      { kind: "home" },
      { kind: "hub", id: "connaught-place" },
      { kind: "home" },
    ];
    for (const to of places) {
      const res = await call(cookie, "POST", "/vehicle/drive", { to, parking: "street" });
      expect(res.status).toBe(201);
      now = ((await res.json()) as { trip: { arrivesAt: number } }).trip.arrivesAt + 1;
      now = addGameMinutes(now, 60);
    }
    const view = (await (await call(cookie, "GET", "/vehicle")).json()) as {
      challans: { id: string; amount: number; paidAt: number | null }[];
    };
    expect(view.challans.length).toBeGreaterThan(0);
    const due = view.challans[0];
    if (!due) throw new Error("no challan");
    const before = await bank(cookie);
    expect((await call(cookie, "POST", `/vehicle/challans/${due.id}/pay`)).status).toBe(201);
    expect(await bank(cookie)).toBe(before - due.amount);
    expect((await call(cookie, "POST", `/vehicle/challans/${due.id}/pay`)).status).toBe(409);
  });
});

describe("selling a vehicle", () => {
  type Resale = { value: number; challansDue: number; net: number };
  const quote = async (cookie: string) =>
    ((await (await call(cookie, "GET", "/vehicle")).json()) as { resale: Resale | null }).resale;

  it("sells for a fair used price, logs it on UPI, and frees the slot", async () => {
    const { cookie } = await rich();
    const listing = await buy(cookie, "activa");
    const resale = await quote(cookie);
    expect(resale?.value).toBe(Math.floor((listing.price * 0.9) / 500) * 500);
    const before = await bank(cookie);
    const res = await call(cookie, "POST", "/vehicle/sell", { value: resale?.value });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ vehicle: null, resale: null });
    expect(await bank(cookie)).toBe(before + (resale?.value ?? 0));
    expect(await db.select().from(vehicles).all()).toHaveLength(0);
    const upi = (await (await call(cookie, "GET", "/economy/upi")).json()) as { txns: { note: string }[] };
    expect(upi.txns[0]?.note).toBe("Sold Honda Activa 5G on OldX");
    expect((await call(cookie, "POST", "/vehicle/sell", { value: resale?.value })).status).toBe(409);
  });

  it("is worth less after months on the road", async () => {
    const { cookie } = await rich();
    await buy(cookie, "alto");
    const fresh = (await quote(cookie))?.value ?? 0;
    now = gameToReal({ year: 2027, month: 9, day: 3, hour: 10, minute: 0 });
    expect((await quote(cookie))?.value).toBeLessThan(fresh);
  });

  it("clears unpaid challans out of the sale", async () => {
    const { cookie, playerId } = await rich();
    await buy(cookie, "activa");
    await db
      .insert(challans)
      .values({ id: "c1", playerId, offence: "no-helmet", amount: 1000, issuedAt: new Date(now + 1) });
    const resale = await quote(cookie);
    expect(resale?.challansDue).toBe(1000);
    const before = await bank(cookie);
    expect((await call(cookie, "POST", "/vehicle/sell", { value: resale?.value })).status).toBe(201);
    expect(await bank(cookie)).toBe(before + (resale?.net ?? 0));
    const row = await db.select().from(challans).where(eq(challans.id, "c1")).get();
    expect(row?.paidAt).not.toBeNull();
  });

  it("refuses a stale price and changes nothing", async () => {
    const { cookie } = await rich();
    await buy(cookie, "activa");
    const resale = await quote(cookie);
    const before = await bank(cookie);
    const res = await call(cookie, "POST", "/vehicle/sell", { value: (resale?.value ?? 0) + 500 });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "price_changed" });
    expect(await bank(cookie)).toBe(before);
    expect(await db.select().from(vehicles).all()).toHaveLength(1);
  });
});
