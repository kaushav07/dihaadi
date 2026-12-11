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
    const offer = await online(cookie, "rapidoo");
    await call(cookie, "POST", "/gigs/accept", { offerId: offer.id });
    await teleport(offer.pickup);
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
