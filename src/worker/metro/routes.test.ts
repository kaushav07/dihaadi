import { beforeEach, describe, expect, it } from "vitest";
import { addGameMinutes, gameToReal } from "../../shared/clock";
import { CARD, cardFare, gameMoment } from "../../shared/metro-rules";
import { MIN_FARE } from "../../shared/metro-trip";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { playerLocations } from "../db/schema";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
/** A Wednesday, mid-morning peak on the World Clock. */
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
      headers: { ...json, ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
}

const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "laxmi-nagar" };

/** A signed-in Player standing in Laxmi Nagar metro station. */
async function atLaxmiNagar(): Promise<string> {
  const res = await call(null, "POST", "/auth/dev-login", { name: "Asha" });
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  expect((await call(cookie, "POST", "/travel", { to: { kind: "station", id: "laxmi-nagar" } })).status).toBe(201);
  now = addGameMinutes(now, 15);
  return cookie;
}

async function bank(cookie: string): Promise<number> {
  return ((await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number }).bankBalance;
}

async function rideTo(cookie: string, lineId: string, toStationId: string) {
  const res = await call(cookie, "POST", "/metro/ride", { lineId, toStationId });
  expect(res.status).toBe(201);
  const body = (await res.json()) as { trip: { arrivesAt: number } };
  now = body.trip.arrivesAt + 1;
}

describe("metro smart card", () => {
  it("sells a card for the deposit plus its value, and recharges it", async () => {
    const cookie = await atLaxmiNagar();
    const before = await bank(cookie);
    const res = await call(cookie, "POST", "/metro/card", { value: 100 });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ card: { balance: 100, deposit: CARD.deposit }, price: 150 });
    expect(await bank(cookie)).toBe(before - 150);
    expect((await call(cookie, "POST", "/metro/card", { value: 100 })).status).toBe(409);
    const up = await call(cookie, "POST", "/metro/card/recharge", { amount: 200 });
    expect(up.status).toBe(201);
    expect(((await up.json()) as { card: { balance: number } }).card.balance).toBe(300);
    expect((await call(cookie, "POST", "/metro/card/recharge", { amount: 3000 })).status).toBe(400);
    expect(await bank(cookie)).toBe(before - 350);
  });

  it("refuses a card away from a station", async () => {
    const res = await call(null, "POST", "/auth/dev-login", { name: "Ravi" });
    const cookie = (res.headers.getSetCookie()[0] ?? "").split(";")[0] ?? "";
    await call(cookie, "POST", "/life", life);
    expect((await call(cookie, "POST", "/metro/card", { value: 100 })).status).toBe(409);
  });

  it("taps in, rides, and takes the discounted fare off the card at the exit", async () => {
    const cookie = await atLaxmiNagar();
    await call(cookie, "POST", "/metro/card", { value: 100 });
    // Not past the gates yet: no boarding.
    expect((await call(cookie, "POST", "/metro/ride", { lineId: "blue-branch", toStationId: "vaishali" })).status).toBe(
      409,
    );
    expect((await call(cookie, "POST", "/metro/tap-in", { media: "card" })).status).toBe(201);
    expect((await call(cookie, "POST", "/metro/tap-in", { media: "card" })).status).toBe(409);
    expect((await call(cookie, "POST", "/travel", { to: { kind: "station", id: "nirman-vihar" } })).status).toBe(409);
    await rideTo(cookie, "blue-branch", "vaishali");
    const loc = (await (await call(cookie, "GET", "/location")).json()) as { place: { id: string } };
    expect(loc.place.id).toBe("vaishali");
    const out = await call(cookie, "POST", "/metro/tap-out");
    expect(out.status).toBe(201);
    const body = (await out.json()) as { fare: number; charged: number; card: { balance: number }; inside: null };
    expect(body.charged).toBe(cardFare(body.fare, gameMoment(now).minuteOfDay));
    expect(body.card.balance).toBe(100 - body.charged);
    expect(body.inside).toBeNull();
  });

  it("keeps the gate shut when the card is below the minimum fare", async () => {
    const cookie = await atLaxmiNagar();
    await call(cookie, "POST", "/metro/card", { value: 100 });
    // Spend the card down with same-station exits.
    for (let i = 0; i < 20; i++) {
      if ((await call(cookie, "POST", "/metro/tap-in", { media: "card" })).status !== 201) break;
      await call(cookie, "POST", "/metro/tap-out");
    }
    const state = (await (await call(cookie, "GET", "/metro")).json()) as { card: { balance: number } };
    expect(state.card.balance).toBeLessThan(CARD.minEntryBalance);
    const res = await call(cookie, "POST", "/metro/tap-in", { media: "card" });
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ error: "card_low" });
    expect(MIN_FARE).toBe(11);
  });

  it("stamps every station the train calls at or passes, interchanges for each of their lines", async () => {
    const cookie = await atLaxmiNagar();
    await call(cookie, "POST", "/metro/card", { value: 100 });
    await call(cookie, "POST", "/metro/tap-in", { media: "card" });
    const res = await call(cookie, "POST", "/metro/ride", { lineId: "blue-branch", toStationId: "anand-vihar" });
    expect(res.status).toBe(201);
    const { stamped } = (await res.json()) as { stamped: { id: string }[] };
    expect(stamped.map((s) => s.id)).toEqual(
      ["laxmi-nagar", "nirman-vihar", "preet-vihar", "karkarduma", "anand-vihar"].map((id) => `station:${id}`),
    );
    const book = (await (await call(cookie, "GET", "/collections")).json()) as {
      stations: number;
      badges: { id: string; have: number }[];
    };
    expect(book.stations).toBe(5);
    // The Vaishali branch is part of the Blue Line.
    expect(book.badges.find((b) => b.id === "metro:blue")?.have).toBe(5);
    // Karkarduma and Anand Vihar are on the Pink Line too.
    expect(book.badges.find((b) => b.id === "metro:pink")?.have).toBe(2);
  });

  it("runs no trains in the small hours", async () => {
    const cookie = await atLaxmiNagar();
    await call(cookie, "POST", "/metro/card", { value: 100 });
    await call(cookie, "POST", "/metro/tap-in", { media: "card" });
    now = gameToReal({ year: 2027, month: 3, day: 4, hour: 2, minute: 30 });
    const res = await call(cookie, "POST", "/metro/ride", { lineId: "blue-branch", toStationId: "vaishali" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "no_service" });
  });
});

describe("metro token", () => {
  it("sells a token priced by distance that only opens its own station", async () => {
    const cookie = await atLaxmiNagar();
    const before = await bank(cookie);
    const res = await call(cookie, "POST", "/metro/token", { toStationId: "vaishali" });
    expect(res.status).toBe(201);
    const { price } = (await res.json()) as { price: number };
    expect(price).toBeGreaterThanOrEqual(MIN_FARE);
    expect(await bank(cookie)).toBe(before - price);
    expect((await call(cookie, "POST", "/metro/token", { toStationId: "vaishali" })).status).toBe(409);
    expect((await call(cookie, "POST", "/metro/tap-in", { media: "token" })).status).toBe(201);
    await rideTo(cookie, "blue-branch", "vaishali");
    const out = await call(cookie, "POST", "/metro/tap-out");
    expect(out.status).toBe(201);
    expect(await out.json()).toMatchObject({ charged: 0, inside: null, token: null });
  });

  it("sells no DMRC token to another operator's station", async () => {
    const cookie = await atLaxmiNagar();
    const before = await bank(cookie);
    for (const toStationId of ["alpha-1", "cyber-city"]) {
      const res = await call(cookie, "POST", "/metro/token", { toStationId });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "no_route" });
    }
    expect(await bank(cookie)).toBe(before);
  });

  it("charges the excess fare when the token was for a shorter journey", async () => {
    const cookie = await atLaxmiNagar();
    await call(cookie, "POST", "/metro/token", { toStationId: "nirman-vihar" });
    await call(cookie, "POST", "/metro/tap-in", { media: "token" });
    await rideTo(cookie, "blue-branch", "vaishali");
    const before = await bank(cookie);
    const out = (await (await call(cookie, "POST", "/metro/tap-out")).json()) as { charged: number; fare: number };
    expect(out.charged).toBeGreaterThan(0);
    expect(await bank(cookie)).toBe(before - out.charged);
  });

  it("will not open the gate for a token an hour old", async () => {
    const cookie = await atLaxmiNagar();
    await call(cookie, "POST", "/metro/token", { toStationId: "vaishali" });
    now = addGameMinutes(now, 61);
    const res = await call(cookie, "POST", "/metro/tap-in", { media: "token" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "token_expired" });
    // The counter no longer shows it as held, so its "buy a token" button is live again.
    expect(await (await call(cookie, "GET", "/metro")).json()).toMatchObject({ token: null });
    // An expired token does not stop buying a fresh one.
    expect((await call(cookie, "POST", "/metro/token", { toStationId: "vaishali" })).status).toBe(201);
  });
});

describe("Namo Bharat premium coach", () => {
  async function atMuradnagar(): Promise<string> {
    const res = await call(null, "POST", "/auth/dev-login", { name: "Meera" });
    const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
    const cookie = header.split(";")[0] ?? "";
    const home = { ...life, cityId: "ghaziabad", areaId: "ghaziabad-muradnagar" };
    expect((await call(cookie, "POST", "/life", home)).status).toBe(201);
    expect((await call(cookie, "POST", "/travel", { to: { kind: "station", id: "muradnagar" } })).status).toBe(201);
    now = addGameMinutes(now, 15);
    expect((await call(cookie, "POST", "/metro/card", { value: 200 })).status).toBe(201);
    expect((await call(cookie, "POST", "/metro/tap-in", { media: "card" })).status).toBe(201);
    return cookie;
  }

  it("charges the premium over the standard fare at boarding", async () => {
    const cookie = await atMuradnagar();
    const before = await bank(cookie);
    const res = await call(cookie, "POST", "/metro/ride", {
      lineId: "namo-bharat",
      toStationId: "duhai",
      premium: true,
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ premium: true, surcharge: 10 });
    expect(await bank(cookie)).toBe(before - 10);
  });

  it("has no premium coach on other lines", async () => {
    const cookie = await atLaxmiNagar();
    expect((await call(cookie, "POST", "/metro/card", { value: 100 })).status).toBe(201);
    expect((await call(cookie, "POST", "/metro/tap-in", { media: "card" })).status).toBe(201);
    const res = await call(cookie, "POST", "/metro/ride", {
      lineId: "blue",
      toStationId: "nirman-vihar",
      premium: true,
    });
    expect(res.status).toBe(400);
  });
});

describe("Namo Bharat's own gates", () => {
  /** A signed-in Player standing at Anand Vihar, where the metro and Namo Bharat meet. */
  async function atAnandVihar(): Promise<string> {
    const cookie = await atLaxmiNagar();
    await standAt("anand-vihar");
    return cookie;
  }

  /** Puts the (only) Player at a station, as if they had walked there. */
  async function standAt(stationId: string) {
    await db.update(playerLocations).set({ place: `station:${stationId}`, tripFrom: null });
  }

  it("sells a QR ticket at the machine that opens Namo Bharat's gates, with nothing more at the exit", async () => {
    const cookie = await atAnandVihar();
    const before = await bank(cookie);
    const qr = await call(cookie, "POST", "/metro/qr", { toStationId: "ghaziabad-rrts" });
    expect(qr.status).toBe(201);
    expect(await qr.json()).toMatchObject({ price: 30, qr: { from: "anand-vihar", to: "ghaziabad-rrts" } });
    expect((await call(cookie, "POST", "/metro/qr", { toStationId: "guldhar" })).status).toBe(409);
    // A QR ticket is no use at the metro's gates.
    expect((await call(cookie, "POST", "/metro/tap-in", { media: "qr" })).status).toBe(409);
    const tap = await call(cookie, "POST", "/metro/tap-in", { media: "qr", system: "rrts" });
    expect(tap.status).toBe(201);
    expect(await tap.json()).toMatchObject({ qr: null, inside: { system: "rrts", media: "qr" } });
    await rideTo(cookie, "namo-bharat", "ghaziabad-rrts");
    const out = await call(cookie, "POST", "/metro/tap-out", {});
    expect(out.status).toBe(201);
    expect(await out.json()).toMatchObject({ charged: 0, fare: 30 });
    expect(await bank(cookie)).toBe(before - 30);
  });

  it("will not take a metro token, nor let metro riders board Namo Bharat", async () => {
    const cookie = await atAnandVihar();
    expect((await call(cookie, "POST", "/metro/token", { toStationId: "laxmi-nagar" })).status).toBe(201);
    const refused = await call(cookie, "POST", "/metro/tap-in", { media: "token", system: "rrts" });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: "token_not_rrts" });
    expect((await call(cookie, "POST", "/metro/tap-in", { media: "token" })).status).toBe(201);
    const wrong = await call(cookie, "POST", "/metro/ride", { lineId: "namo-bharat", toStationId: "sahibabad" });
    expect(wrong.status).toBe(409);
    expect(await wrong.json()).toMatchObject({ error: "wrong_gates" });
  });

  it("takes the NCMC card at Namo Bharat's gates, at the chart fare", async () => {
    const cookie = await atAnandVihar();
    expect((await call(cookie, "POST", "/metro/card", { value: 200 })).status).toBe(201);
    expect((await call(cookie, "POST", "/metro/tap-in", { media: "card", system: "rrts" })).status).toBe(201);
    await rideTo(cookie, "namo-bharat", "sahibabad");
    const out = await call(cookie, "POST", "/metro/tap-out", {});
    expect(out.status).toBe(201);
    expect(await out.json()).toMatchObject({ charged: 20, card: { balance: 180 } });
  });

  it("sells a QR ticket on the phone from anywhere, and a premium one rides the premium coach", async () => {
    const cookie = await atLaxmiNagar();
    const res = await call(cookie, "POST", "/metro/qr", {
      fromStationId: "anand-vihar",
      toStationId: "ghaziabad-rrts",
      premium: true,
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ price: 40, qr: { premium: true } });
    await standAt("anand-vihar");
    expect((await call(cookie, "POST", "/metro/tap-in", { media: "qr", system: "rrts" })).status).toBe(201);
    const before = await bank(cookie);
    const ride = await call(cookie, "POST", "/metro/ride", {
      lineId: "namo-bharat",
      toStationId: "ghaziabad-rrts",
      premium: true,
    });
    expect(ride.status).toBe(201);
    expect(await ride.json()).toMatchObject({ premium: true, surcharge: 0 });
    expect(await bank(cookie)).toBe(before);
  });
});
