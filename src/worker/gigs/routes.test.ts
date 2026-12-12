import { beforeEach, describe, expect, it } from "vitest";
import { addGameMinutes, gameToReal } from "../../shared/clock";
import type { ActiveGig, GigOffer } from "../../shared/gigs";
import { gameDateKey } from "../../shared/jobs/game-time";
import { START_OVER_PHRASE } from "../../shared/life";
import { type Place, placeKey } from "../../shared/travel";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { gigPartners } from "../db/schema";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
const START = gameToReal({ year: 2027, month: 3, day: 4, hour: 16, minute: 0 });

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

async function withLife(): Promise<string> {
  const res = await call(null, "POST", "/auth/dev-login", { name: "Asha" });
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  return cookie;
}

/** Puts the Player straight at a place, as if they had walked there. */
async function teleport(place: Place) {
  await db.run(`insert into player_locations (player_id, place) select player_id, '${placeKey(place)}' from lives where true
    on conflict(player_id) do update set place = excluded.place, trip_from = null, departs_at = null, arrives_at = null`);
}

/** Gives the Player a vehicle of their own, id "v1". */
async function ownVehicle(model: string) {
  await db.run(`insert into vehicles (id, player_id, model, year, fuel, puc_until, insured_until, bought_at)
    select 'v1', player_id, '${model}', 2020, 3000, 0, 0, 0 from lives`);
}

const balance = async (cookie: string) =>
  ((await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number }).bankBalance;

async function online(cookie: string, app = "zwiggy-partner"): Promise<GigOffer> {
  const res = await call(cookie, "POST", "/gigs/online", { app });
  expect(res.status).toBe(200);
  const { offer } = (await res.json()) as { offer: GigOffer | null };
  expect(offer).not.toBeNull();
  return offer as GigOffer;
}

describe("/api/gigs", () => {
  it("needs a signed-in Player", async () => {
    expect((await call(null, "GET", "/gigs")).status).toBe(401);
  });

  it("goes online, takes an order, picks up, delivers and gets paid", async () => {
    const cookie = await withLife();
    await teleport({ kind: "station", id: "rajiv-chowk" });
    const offer = await online(cookie);
    expect((await call(cookie, "POST", "/gigs/accept", { offerId: "nope" })).status).toBe(409);
    const accepted = await call(cookie, "POST", "/gigs/accept", { offerId: offer.id });
    expect(accepted.status).toBe(200);
    const { gig } = (await accepted.json()) as { gig: ActiveGig };

    // Not at the pickup yet (unless it is right here).
    if (placeKey(offer.pickup) !== "station:rajiv-chowk") {
      expect((await call(cookie, "POST", "/gigs/pickup")).status).toBe(409);
    }
    await teleport(offer.pickup);
    expect((await call(cookie, "POST", "/gigs/pickup")).status).toBe(200);
    expect((await call(cookie, "POST", "/gigs/deliver")).status).toBe(409);
    await teleport(offer.drop);
    now = addGameMinutes(START, 30);
    const res = await call(cookie, "POST", "/gigs/deliver");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { pay: { total: number; late: boolean; tip: number }; bankBalance: number };
    expect(body.pay.late).toBe(false);
    expect(body.pay.total).toBe(gig.pay.base + gig.pay.surge + body.pay.tip);
    expect(body.bankBalance).toBe(12000 + body.pay.total);
    expect(await balance(cookie)).toBe(12000 + body.pay.total);
    // Paid once only.
    expect((await call(cookie, "POST", "/gigs/deliver")).status).toBe(409);
    const view = (await (await call(cookie, "GET", "/gigs")).json()) as { stats: { completed: number }; gig: null };
    expect(view.stats.completed).toBe(1);
    expect(view.gig).toBeNull();
  });

  it("rates the partner, logs the payout in the UPI history and pays the daily target bonus", async () => {
    const cookie = await withLife();
    await teleport({ kind: "station", id: "rajiv-chowk" });
    const offer = await online(cookie);
    await call(cookie, "POST", "/gigs/accept", { offerId: offer.id });
    await teleport(offer.pickup);
    await call(cookie, "POST", "/gigs/pickup");
    await teleport(offer.drop);
    // One short of today's target already done (each app counts its own gigs).
    const today = `${gameDateKey(now)}:${offer.app}`;
    await db.run(`update gig_partners set day_key = '${today}', day_orders = 19`);
    const res = await call(cookie, "POST", "/gigs/deliver");
    const body = (await res.json()) as {
      pay: { total: number; bonus: number; rating: number };
      stats: { stars: number; today: number };
    };
    expect(body.pay.bonus).toBe(300);
    expect(body.stats.today).toBe(20);
    expect(body.stats.stars).toBe(Math.round(480 * 0.9 + body.pay.rating * 10));
    const upi = (await (await call(cookie, "GET", "/economy/upi")).json()) as {
      txns: { amount: number; note: string }[];
    };
    expect(upi.txns[0]).toMatchObject({ amount: body.pay.total, note: "Gig payout" });
  });

  it("sends fewer orders to a partner with a low rating", async () => {
    const cookie = await withLife();
    await teleport({ kind: "station", id: "rajiv-chowk" });
    await online(cookie);
    await db.run("update gig_partners set stars = 300");
    let none = 0;
    for (let i = 0; i < 12; i++) {
      const res = await call(cookie, "POST", "/gigs/skip");
      if (((await res.json()) as { offer: unknown }).offer === null) none++;
    }
    expect(none).toBeGreaterThan(3);
  });

  it("lets only one of two simultaneous deliveries pay", async () => {
    const cookie = await withLife();
    await teleport({ kind: "station", id: "rajiv-chowk" });
    const offer = await online(cookie);
    await call(cookie, "POST", "/gigs/accept", { offerId: offer.id });
    await teleport(offer.pickup);
    await call(cookie, "POST", "/gigs/pickup");
    await teleport(offer.drop);
    const [a, b] = await Promise.all([call(cookie, "POST", "/gigs/deliver"), call(cookie, "POST", "/gigs/deliver")]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const paid = (await (a.status === 200 ? a : b).json()) as { pay: { total: number } };
    expect(await balance(cookie)).toBe(12000 + paid.pay.total);
  });

  it("drives ride gigs to the drop as a trip", async () => {
    const cookie = await withLife();
    await teleport({ kind: "station", id: "rajiv-chowk" });
    await ownVehicle("activa");
    const offer = await online(cookie, "rapidoo");
    await call(cookie, "POST", "/gigs/accept", { offerId: offer.id });
    await teleport(offer.pickup);
    // Already at the pickup: nowhere to ride to until the passenger is on board.
    expect((await call(cookie, "POST", "/gigs/drive")).status).toBe(409);
    await call(cookie, "POST", "/gigs/pickup");
    const drive = await call(cookie, "POST", "/gigs/drive");
    expect(drive.status).toBe(201);
    const { trip } = (await drive.json()) as { trip: { arrivesAt: number; fare: number } };
    expect(trip.fare).toBe(0);
    expect((await call(cookie, "POST", "/gigs/deliver")).status).toBe(409);
    now = trip.arrivesAt;
    expect((await call(cookie, "POST", "/gigs/deliver")).status).toBe(200);
    expect(await balance(cookie)).toBeGreaterThan(12000);
  });

  it("rides a delivery gig on the company e-bike: pickup and drop, no fare, inside the deadline", async () => {
    const cookie = await withLife();
    await teleport({ kind: "station", id: "rajiv-chowk" });
    const offer = await online(cookie);
    const { gig } = (await (await call(cookie, "POST", "/gigs/accept", { offerId: offer.id })).json()) as {
      gig: ActiveGig;
    };
    const before = await balance(cookie);
    if (placeKey(offer.pickup) !== "station:rajiv-chowk") {
      const toPickup = await call(cookie, "POST", "/gigs/ride");
      expect(toPickup.status).toBe(201);
      const r = (await toPickup.json()) as { trip: { arrivesAt: number; fare: number }; wheels: { kind: string } };
      expect(r.wheels.kind).toBe("company-ebike");
      expect(r.trip.fare).toBe(0);
      // Still riding: the pickup waits for the arrival.
      const early = await call(cookie, "POST", "/gigs/pickup");
      expect(early.status).toBe(409);
      expect(((await early.json()) as { arrivesAt: number }).arrivesAt).toBe(r.trip.arrivesAt);
      now = r.trip.arrivesAt;
    }
    expect((await call(cookie, "POST", "/gigs/pickup")).status).toBe(200);
    const toDrop = await call(cookie, "POST", "/gigs/ride");
    expect(toDrop.status).toBe(201);
    now = ((await toDrop.json()) as { trip: { arrivesAt: number } }).trip.arrivesAt;
    expect(now).toBeLessThanOrEqual(gig.deadlineAt);
    expect(await balance(cookie)).toBe(before);
    const done = (await (await call(cookie, "POST", "/gigs/deliver")).json()) as { pay: { late: boolean } };
    expect(done.pay.late).toBe(false);
    expect(await balance(cookie)).toBeGreaterThan(before);
  });

  it("rides the Player's own scooter on delivery gigs when they have one", async () => {
    const cookie = await withLife();
    await teleport({ kind: "station", id: "rajiv-chowk" });
    await ownVehicle("activa");
    const view = (await (await call(cookie, "GET", "/gigs")).json()) as { wheels: Record<string, { kind: string }> };
    expect(view.wheels["zwiggy-partner"]).toMatchObject({ kind: "own", vehicleId: "v1" });
    expect(view.wheels["ubar-driver"]).toMatchObject({ kind: "rental", fee: 700, paid: false });
    // A towed scooter is no use: back to the company e-bike.
    await db.run("update vehicles set impounded_at = 1");
    const towed = (await (await call(cookie, "GET", "/gigs")).json()) as { wheels: Record<string, { kind: string }> };
    expect(towed.wheels["zwiggy-partner"]?.kind).toBe("company-ebike");
  });

  it("makes ride apps rent a vehicle for the day without one of the Player's own", async () => {
    const cookie = await withLife();
    await teleport({ kind: "station", id: "rajiv-chowk" });
    const refused = await call(cookie, "POST", "/gigs/online", { app: "ubar-driver" });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: "needs_vehicle", vehicle: "car", fee: 700 });
    const rented = await call(cookie, "POST", "/gigs/online", { app: "ubar-driver", rent: true });
    expect(rented.status).toBe(200);
    expect(await rented.json()).toMatchObject({ wheels: { kind: "rental", paid: true }, bankBalance: 12000 - 700 });
    // Paid for the day: going online again costs nothing.
    await call(cookie, "POST", "/gigs/offline");
    expect((await call(cookie, "POST", "/gigs/online", { app: "ubar-driver" })).status).toBe(200);
    expect(await balance(cookie)).toBe(12000 - 700);
    // The next game day needs fresh rent.
    await call(cookie, "POST", "/gigs/offline");
    now = addGameMinutes(START, 24 * 60);
    expect((await call(cookie, "POST", "/gigs/online", { app: "ubar-driver" })).status).toBe(409);
  });

  it("rents the scooter and the car separately: the cheap one does not cover the other", async () => {
    const cookie = await withLife();
    await teleport({ kind: "station", id: "rajiv-chowk" });
    expect((await call(cookie, "POST", "/gigs/online", { app: "rapidoo", rent: true })).status).toBe(200);
    await call(cookie, "POST", "/gigs/offline");
    const view = (await (await call(cookie, "GET", "/gigs")).json()) as { wheels: Record<string, unknown> };
    expect(view.wheels["ubar-driver"]).toMatchObject({ kind: "rental", paid: false });
    const car = await call(cookie, "POST", "/gigs/online", { app: "ubar-driver" });
    expect(car.status).toBe(409);
    expect(await car.json()).toMatchObject({ error: "needs_vehicle", vehicle: "car" });
    const rented = await call(cookie, "POST", "/gigs/online", { app: "ubar-driver", rent: true });
    expect(await rented.json()).toMatchObject({ bankBalance: 12000 - 180 - 700 });
  });

  it("refuses the rent without the money for it", async () => {
    const cookie = await withLife();
    await db.run("update lives set bank_balance = 100");
    const res = await call(cookie, "POST", "/gigs/online", { app: "rapidoo", rent: true });
    expect(res.status).toBe(402);
    expect(await balance(cookie)).toBe(100);
  });

  it("cancels an accepted gig with a small rating hit, and lets the partner go offline", async () => {
    const cookie = await withLife();
    await teleport({ kind: "station", id: "rajiv-chowk" });
    const offer = await online(cookie);
    expect((await call(cookie, "POST", "/gigs/cancel")).status).toBe(409);
    await call(cookie, "POST", "/gigs/accept", { offerId: offer.id });
    const res = await call(cookie, "POST", "/gigs/cancel");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ cancelled: offer.id, stars: 475 });
    const view = (await (await call(cookie, "GET", "/gigs")).json()) as { gig: unknown; stats: { stars: number } };
    expect(view.gig).toBeNull();
    expect(view.stats.stars).toBe(475);
    expect((await call(cookie, "POST", "/gigs/offline")).status).toBe(200);
  });

  it("skips offers, stays online, and goes offline only without a gig", async () => {
    const cookie = await withLife();
    const first = await online(cookie, "zeptoh-rider");
    const skip = await call(cookie, "POST", "/gigs/skip");
    const { offer } = (await skip.json()) as { offer: GigOffer };
    expect(offer.id).not.toBe(first.id);
    await call(cookie, "POST", "/gigs/accept", { offerId: offer.id });
    expect((await call(cookie, "POST", "/gigs/offline")).status).toBe(409);
    expect((await call(cookie, "POST", "/gigs/online", { app: "rapidoo" })).status).toBe(409);
  });

  it("forgets the partner record when the Life starts over", async () => {
    const cookie = await withLife();
    await online(cookie);
    await call(cookie, "DELETE", "/life", { confirm: START_OVER_PHRASE });
    expect(await db.select().from(gigPartners)).toHaveLength(0);
  });
});
