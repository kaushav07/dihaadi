// Test-only: a Worker with an in-memory database and a settable clock, for the social routes.
import { eq } from "drizzle-orm";
import { expect } from "vitest";
import { gameToReal } from "../../shared/clock";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { lives, playerLocations } from "../db/schema";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const env = { DEV_LOGIN: "1" } as unknown as Env;

/** A real instant on a game day in April 2027 (the 8th is a Thursday). */
export const at = (hour: number, day = 8) => gameToReal({ year: 2027, month: 4, day, hour, minute: 0 });

export function socialKit() {
  const db: Db = createTestDb();
  const clock = { now: at(18) };
  let ids = 0;
  const app = createApp({
    presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
    identify: async () => null,
    db: () => db,
    oauth: () => null,
    now: () => clock.now,
    newId: () => `p${++ids}`,
  });
  let cookie = "";

  async function call(method: string, path: string, body?: unknown, signedIn = true) {
    const res = await app.request(
      `${BASE}/api${path}`,
      {
        method,
        headers: { "content-type": "application/json", ...(signedIn && cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      env,
    );
    return { status: res.status, body: (await res.json().catch(() => null)) as Record<string, unknown> };
  }

  /** Signs in a Player with a new Life (₹12,000) in `areaId`. */
  async function withLife(cityId = "noida", areaId = "noida-sector-62") {
    const res = await app.request(
      `${BASE}/api/auth/dev-login`,
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Asha" }) },
      env,
    );
    const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
    cookie = header.split(";")[0] ?? "";
    const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId, areaId };
    expect((await call("POST", "/life", life)).status).toBe(201);
  }

  async function playerId() {
    const life = await db.select().from(lives).get();
    if (!life) throw new Error("no life");
    return life.playerId;
  }

  /** Puts the Player at a place key without travelling there. */
  async function moveTo(place: string) {
    const id = await playerId();
    await db
      .insert(playerLocations)
      .values({ playerId: id, place })
      .onConflictDoUpdate({ target: playerLocations.playerId, set: { place, tripFrom: null, arrivesAt: null } });
  }

  async function balance() {
    const id = await playerId();
    return (await db.select().from(lives).where(eq(lives.playerId, id)).get())?.bankBalance ?? -1;
  }

  async function setBalance(rupees: number) {
    await db
      .update(lives)
      .set({ bankBalance: rupees })
      .where(eq(lives.playerId, await playerId()));
  }

  return { db, clock, call, withLife, playerId, moveTo, balance, setBalance };
}
