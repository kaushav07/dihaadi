import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { addGameMinutes, gameToReal, realToGame } from "../../shared/clock";
import {
  fillUp,
  listingsFor,
  listingWeek,
  MODELS,
  OffenceSchema,
  tankMilli,
  VALIDITY_DAYS,
} from "../../shared/vehicle";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { challans, lives, vehicles } from "../db/schema";
import { createTestDb } from "../db/test-db";
import { vehicleStore } from "./store";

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
    const view = (await (await call(cookie, "GET", "/vehicle")).json()) as { vehicles: unknown[]; listings: unknown[] };
    expect(view.vehicles).toEqual([]);
    expect(view.listings).toHaveLength(6);
    const listing = await buy(cookie, "activa");
    expect(await bank(cookie)).toBe(500000 - listing.price);
    const again = await call(cookie, "POST", "/vehicle/buy", { listingId: listing.id });
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ error: "already_bought" });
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
    expect(await res.json()).toMatchObject({ rupees: expected.rupees, vehicles: [{ fuel: tankMilli("splendor") }] });
    expect(await bank(cookie)).toBe(before - expected.rupees);
    expect((await call(cookie, "POST", "/vehicle/fuel", { full: true })).status).toBe(409);
  });

  it("renews the PUC and insurance, and sells a helmet once", async () => {
    const { cookie } = await rich();
    await buy(cookie, "activa");
    const before = await bank(cookie);
    const puc = await call(cookie, "POST", "/vehicle/puc");
    expect(puc.status).toBe(201);
    const body = (await puc.json()) as { vehicles: { pucUntil: number }[] };
    expect(body.vehicles[0]?.pucUntil).toBeGreaterThan(now);
    expect((await call(cookie, "POST", "/vehicle/insurance")).status).toBe(201);
    expect((await call(cookie, "POST", "/vehicle/helmet")).status).toBe(201);
    expect((await call(cookie, "POST", "/vehicle/helmet")).status).toBe(409);
    expect(await bank(cookie)).toBe(before - MODELS.activa.puc - MODELS.activa.insurance - 899);
  });

  it("dates a renewed PUC from the test, not from the old certificate", async () => {
    const { cookie } = await rich();
    await buy(cookie, "activa");
    type Garage = { vehicles: { pucUntil: number }[] };
    const first = (await (await call(cookie, "POST", "/vehicle/puc")).json()) as Garage;
    const again = (await (await call(cookie, "POST", "/vehicle/puc")).json()) as Garage;
    expect(again.vehicles[0]?.pucUntil).toBe(first.vehicles[0]?.pucUntil);
    expect(again.vehicles[0]?.pucUntil).toBe(addGameMinutes(now, VALIDITY_DAYS.puc * 24 * 60));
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
    // ITO's lot charges the plain two-wheeler rate.
    expect(await bank(cookie)).toBe(before - 20);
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
    const { cookie, playerId } = await rich();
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
      // Towed or not, a friend fetches it back from the pound.
      await db.update(vehicles).set({ impoundedAt: null }).where(eq(vehicles.playerId, playerId));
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
    Object.values(
      ((await (await call(cookie, "GET", "/vehicle")).json()) as { resale: Record<string, Resale> }).resale,
    )[0];

  it("sells for a fair used price, logs it on UPI, and frees the slot", async () => {
    const { cookie } = await rich();
    const listing = await buy(cookie, "activa");
    const resale = await quote(cookie);
    expect(resale?.value).toBe(Math.floor((listing.price * 0.9) / 500) * 500);
    const before = await bank(cookie);
    const res = await call(cookie, "POST", "/vehicle/sell", { value: resale?.value });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ vehicles: [], resale: {} });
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

describe("a garage of vehicles", () => {
  type View = {
    vehicles: { id: string; model: string; rcTransferred: boolean; impoundedAt: number | null }[];
    impound: Record<string, number>;
    licences: string[];
  };
  const look = async (cookie: string) => (await (await call(cookie, "GET", "/vehicle")).json()) as View;

  it("keeps a scooter and a car, and rides the one picked", async () => {
    const { cookie } = await rich();
    await buy(cookie, "activa");
    await buy(cookie, "alto");
    const view = await look(cookie);
    expect(view.vehicles.map((v) => v.model).sort()).toEqual(["activa", "alto"]);
    const car = view.vehicles.find((v) => v.model === "alto");
    expect((await call(cookie, "POST", "/vehicle/fuel", { vehicleId: car?.id, full: true })).status).toBe(201);
    const res = await call(cookie, "POST", "/vehicle/drive", {
      vehicleId: car?.id,
      to: { kind: "hub", id: "ito" },
      parking: "lot",
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ vehicleId: car?.id });
  });

  it("stops at three", async () => {
    const { cookie, playerId } = await rich();
    await db.update(lives).set({ bankBalance: 2_000_000 }).where(eq(lives.playerId, playerId));
    for (const model of ["activa", "splendor", "alto"]) await buy(cookie, model);
    const fourth = listings().find((l) => l.model === "wagonr");
    const res = await call(cookie, "POST", "/vehicle/buy", { listingId: fourth?.id });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "garage_full" });
  });

  it("gets towed from a no-parking spot, and comes back for the pound fee", async () => {
    const { cookie, playerId } = await rich();
    await buy(cookie, "activa");
    await call(cookie, "POST", "/vehicle/fuel", { full: true });
    let towedAt = 0;
    const stops = [
      { kind: "hub", id: "ito" },
      { kind: "hub", id: "connaught-place" },
    ];
    for (let i = 0; i < 12 && !towedAt; i++) {
      const res = await call(cookie, "POST", "/vehicle/drive", { to: stops[i % 2], parking: "street" });
      expect(res.status).toBe(201);
      const body = (await res.json()) as { towed: boolean; trip: { arrivesAt: number } };
      now = addGameMinutes(body.trip.arrivesAt + 1, 60);
      if (body.towed) towedAt = body.trip.arrivesAt;
      await db
        .update(vehicles)
        .set({ fuel: tankMilli("activa") })
        .where(eq(vehicles.playerId, playerId));
    }
    expect(towedAt).toBeGreaterThan(0);
    const blocked = await call(cookie, "POST", "/vehicle/drive", { to: { kind: "home" }, parking: "lot" });
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toMatchObject({ error: "impounded" });
    const view = await look(cookie);
    const fee = Object.values(view.impound)[0] ?? 0;
    expect(fee).toBe(200);
    const before = await bank(cookie);
    expect((await call(cookie, "POST", "/vehicle/release", {})).status).toBe(201);
    expect(await bank(cookie)).toBe(before - fee);
    expect((await look(cookie)).vehicles[0]?.impoundedAt).toBeNull();
    expect((await call(cookie, "POST", "/vehicle/release", {})).status).toBe(409);
  });

  it("transfers an owner-sold RC at the RTO, once", async () => {
    const { cookie } = await rich();
    const listing = listings().find((l) => l.seller === "owner");
    if (!listing) throw new Error("no owner listing");
    expect((await call(cookie, "POST", "/vehicle/buy", { listingId: listing.id })).status).toBe(201);
    expect((await look(cookie)).vehicles[0]?.rcTransferred).toBe(false);
    expect((await call(cookie, "POST", "/vehicle/rc", {})).status).toBe(201);
    expect((await look(cookie)).vehicles[0]?.rcTransferred).toBe(true);
    expect((await call(cookie, "POST", "/vehicle/rc", {})).status).toBe(409);
  });

  it("charges the licence test, passes on right answers, and remembers the licence", async () => {
    const { cookie } = await rich();
    const test = (await (await call(cookie, "GET", "/vehicle/licence/car")).json()) as {
      fee: number;
      questions: { id: string; options: string[]; answer?: number }[];
    };
    expect(test.questions).toHaveLength(3);
    expect(test.questions[0]?.answer).toBeUndefined();
    const before = await bank(cookie);
    const fail = await call(cookie, "POST", "/vehicle/licence", { kind: "car", answers: {} });
    expect(await fail.json()).toMatchObject({ passed: false });
    expect(await bank(cookie)).toBe(before - test.fee);
    const { LICENCE_QUESTIONS } = await import("../../shared/vehicle");
    const answers = Object.fromEntries(
      test.questions.map((q) => [q.id, LICENCE_QUESTIONS.find((x) => x.id === q.id)?.answer ?? 0]),
    );
    const pass = await call(cookie, "POST", "/vehicle/licence", { kind: "car", answers });
    expect(await pass.json()).toMatchObject({ passed: true, licences: ["car"] });
    expect((await call(cookie, "POST", "/vehicle/licence", { kind: "car", answers })).status).toBe(409);
  });
});

describe("a drive with every challan at once", () => {
  it("files them all, past D1's five-term compound select", async () => {
    const { cookie, playerId } = await rich();
    await buy(cookie, "activa");
    const vehicle = await db.select().from(vehicles).get();
    if (!vehicle) throw new Error("no vehicle");
    const fines = OffenceSchema.options.map((offence) => ({ offence, amount: 100 }));
    const trip = {
      from: { kind: "home" } as const,
      to: { kind: "home" } as const,
      departsAt: now,
      arrivesAt: now + 1,
      fare: 0,
    };
    expect(await vehicleStore(db).drive(playerId, vehicle.id, trip, 0, fines, false)).not.toBeNull();
    expect(await db.select().from(challans)).toHaveLength(fines.length);
  });
});
