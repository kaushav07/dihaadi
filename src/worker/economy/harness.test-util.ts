import { eq } from "drizzle-orm";
import { expect } from "vitest";
import { gameToReal, REAL_DAY_MS } from "../../shared/clock";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { lives, playerLocations, playerNeeds } from "../db/schema";
import { createTestDb } from "../db/test-db";
import type { EconomyView } from "./view";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;

/**
 * A test Worker with one Player, for the economy's side tests (investing, hustles, exams): a fresh
 * test DB, a movable World Clock and helpers to post, read the view and stand somewhere.
 */
export function economyHarness(
  start = gameToReal({ year: 2027, month: 2, day: 10, hour: 10, minute: 0 }),
  random?: () => number,
) {
  const db: Db = createTestDb();
  const clock = { now: start };
  let ids = 0;
  const app = createApp({
    presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
    identify: async () => null,
    db: () => db,
    oauth: () => null,
    now: () => clock.now,
    random,
    newId: () => `p${++ids}`,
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

  const setBalance = (n: number) =>
    db.update(lives).set({ bankBalance: n, txnNote: "Test top-up" }).where(eq(lives.playerId, "p1"));
  const balance = async () => (await db.select().from(lives).where(eq(lives.playerId, "p1")).get())?.bankBalance ?? 0;

  async function withLife(money = 100_000, areaId = "laxmi-nagar"): Promise<string> {
    const res = await call(null, "POST", "/auth/dev-login", { name: "Asha" });
    const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
    const cookie = header.split(";")[0] ?? "";
    const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId };
    expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
    await call(cookie, "GET", "/economy");
    await setBalance(money);
    return cookie;
  }

  async function view(cookie: string): Promise<EconomyView> {
    const res = await call(cookie, "GET", "/economy");
    expect(res.status).toBe(200);
    return (await res.json()) as EconomyView;
  }

  async function post(cookie: string, path: string, body?: unknown) {
    const res = await call(cookie, "POST", `/economy${path}`, body ?? {});
    return {
      status: res.status,
      body: (await res.json()) as EconomyView & { error?: string } & Record<string, unknown>,
    };
  }

  async function upi(cookie: string) {
    const res = await call(cookie, "GET", "/economy/upi");
    return ((await res.json()) as { txns: { amount: number; note: string }[] }).txns;
  }

  /** Puts the Player at a place key ("home", "station:rajiv-chowk", "area:hauz-khas"…). */
  async function standAt(place: string) {
    await db.delete(playerLocations).where(eq(playerLocations.playerId, "p1"));
    if (place !== "home") await db.insert(playerLocations).values({ playerId: "p1", place } as never);
  }

  /** Sets Energy (and Bhookh) as of now: a full night's sleep by default. */
  async function rest(energy = 100) {
    const at = new Date(clock.now);
    await db
      .insert(playerNeeds)
      .values({ playerId: "p1", bhookh: 80, energy, updatedAt: at, seenAt: at })
      .onConflictDoUpdate({ target: playerNeeds.playerId, set: { bhookh: 80, energy, updatedAt: at, seenAt: at } });
  }

  /** Sets the World Clock to a game date and hour. */
  function at(year: number, month: number, day: number, hour = 10) {
    clock.now = gameToReal({ year, month, day, hour, minute: 0 });
  }

  /** Moves the World Clock on by whole game months (one real day each). */
  const months = (n: number) => {
    clock.now += n * REAL_DAY_MS;
  };

  return { db, clock, call, setBalance, balance, withLife, view, post, upi, standAt, at, months, rest };
}
