import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { gameToReal } from "../../shared/clock";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { lives, playerLocations } from "../db/schema";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
const at = (hour: number, day = 8) => gameToReal({ year: 2027, month: 4, day, hour, minute: 0 });

let db: Db;
let app: ReturnType<typeof createApp>;
let now: number;

beforeEach(() => {
  db = createTestDb();
  now = at(18);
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

/** A signed-in Player with Rs 12,000 living in `areaId`. */
async function withLife(areaId = "laxmi-nagar"): Promise<string> {
  const res = await call(null, "POST", "/auth/dev-login", { name: "Asha" });
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId };
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  return cookie;
}

/** Puts the Player at a place without travelling there. */
async function moveTo(place: string): Promise<void> {
  const life = await db.select().from(lives).get();
  if (!life) throw new Error("no life");
  await db
    .insert(playerLocations)
    .values({ playerId: life.playerId, place })
    .onConflictDoUpdate({ target: playerLocations.playerId, set: { place, tripFrom: null, arrivesAt: null } });
}

async function balance(): Promise<number> {
  return (await db.select().from(lives).where(eq(lives.areaId, "laxmi-nagar")).get())?.bankBalance ?? -1;
}

const accept = (cookie: string, id: string) => call(cookie, "POST", `/quests/${id}/accept`, {});
const complete = (cookie: string, id: string, body: object = {}) =>
  call(cookie, "POST", `/quests/${id}/complete`, body);

describe("/api/quests", () => {
  it("needs a signed-in Player", async () => {
    expect((await call(null, "GET", "/quests")).status).toBe(401);
    expect((await call(null, "POST", "/quests/ito-evening-jam/accept", {})).status).toBe(401);
  });

  it("knows no quest by that id", async () => {
    const cookie = await withLife();
    expect((await accept(cookie, "nope")).status).toBe(404);
    expect((await complete(cookie, "nope")).status).toBe(404);
  });

  describe("accepting", () => {
    it("only where the giver stands", async () => {
      const cookie = await withLife();
      const res = await accept(cookie, "ito-evening-jam");
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ error: "not_here" });
    });

    it("only while the giver is around", async () => {
      const cookie = await withLife();
      await moveTo("station:ito");
      now = at(9);
      expect(await (await accept(cookie, "ito-evening-jam")).json()).toMatchObject({ error: "wrong_hour" });
      now = at(21);
      expect((await accept(cookie, "ito-evening-jam")).status).toBe(409);
      now = at(17);
      expect((await accept(cookie, "ito-evening-jam")).status).toBe(201);
    });

    it("the Indirapuram tanker only while water is short, like the Ghar tanker", async () => {
      const cookie = await withLife();
      await db.update(lives).set({ areaId: "ghaziabad-indirapuram" });
      const month = (m: number) => gameToReal({ year: 2027, month: m, day: 8, hour: 7, minute: 0 });
      now = month(3);
      expect(await (await accept(cookie, "indirapuram-tanker")).json()).toMatchObject({ error: "not_today" });
      now = month(8);
      expect((await accept(cookie, "indirapuram-tanker")).status).toBe(409);
      now = month(7);
      expect((await accept(cookie, "indirapuram-tanker")).status).toBe(201);
    });

    it("not while travelling", async () => {
      const cookie = await withLife();
      const life = await db.select().from(lives).get();
      await db.insert(playerLocations).values({
        playerId: life?.playerId ?? "",
        place: "station:ito",
        tripFrom: "home",
        departsAt: new Date(now - 1000),
        arrivesAt: new Date(now + 60_000),
        fare: 10,
      });
      expect(await (await accept(cookie, "ito-evening-jam")).json()).toMatchObject({ error: "in_transit" });
    });

    it("counts Home as the Area the Player lives in", async () => {
      const cookie = await withLife("shahdara");
      now = at(15);
      expect((await accept(cookie, "shahdara-kite-fight")).status).toBe(201);
    });

    it("once a day", async () => {
      const cookie = await withLife();
      await moveTo("station:ito");
      expect((await accept(cookie, "ito-evening-jam")).status).toBe(201);
      const again = await accept(cookie, "ito-evening-jam");
      expect(again.status).toBe(409);
      expect(await again.json()).toMatchObject({ error: "already_accepted" });
    });
  });

  describe("completing", () => {
    it("needs the quest accepted today", async () => {
      const cookie = await withLife();
      expect(await (await complete(cookie, "ito-evening-jam", { score: 100 })).json()).toMatchObject({
        error: "not_accepted",
      });
    });

    it("checks the mini-game score against the pass mark", async () => {
      const cookie = await withLife();
      await moveTo("station:ito");
      await accept(cookie, "ito-evening-jam");
      const low = await complete(cookie, "ito-evening-jam", { score: 54 });
      expect(low.status).toBe(409);
      expect(await low.json()).toMatchObject({ error: "score_too_low" });
      expect((await complete(cookie, "ito-evening-jam", {})).status).toBe(400);
      expect(await balance()).toBe(12000);
    });

    it("pays the reward once", async () => {
      const cookie = await withLife();
      await moveTo("station:ito");
      await accept(cookie, "ito-evening-jam");
      const res = await complete(cookie, "ito-evening-jam", { score: 80 });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ status: "done", reward: 250, bankBalance: 12250 });
      expect(await balance()).toBe(12250);
      const again = await complete(cookie, "ito-evening-jam", { score: 80 });
      expect(again.status).toBe(409);
      expect(await again.json()).toMatchObject({ error: "already_done" });
      expect(await balance()).toBe(12250);
    });

    it("pays a finished kite-patang or chai-rush run", async () => {
      const runs = [
        { area: "shahdara", place: null, hour: 15, id: "shahdara-kite-fight", reward: 200 },
        { area: "laxmi-nagar", place: "station:noida-sector-18", hour: 17, id: "noida-18-chai-rush", reward: 160 },
        { area: "laxmi-nagar", place: "hub:connaught-place", hour: 9, id: "cp-chai-rush", reward: 150 },
      ];
      for (const run of runs) {
        db = createTestDb();
        const cookie = await withLife(run.area);
        if (run.place) await moveTo(run.place);
        now = at(run.hour);
        expect((await accept(cookie, run.id)).status).toBe(201);
        const res = await complete(cookie, run.id, { score: 60 });
        expect(res.status).toBe(200);
        expect(await res.json()).toMatchObject({ status: "done", reward: run.reward, bankBalance: 12000 + run.reward });
      }
    });

    it("pays once under a double submit", async () => {
      const cookie = await withLife();
      await moveTo("station:ito");
      await accept(cookie, "ito-evening-jam");
      const results = await Promise.all(
        Array.from({ length: 5 }, () => complete(cookie, "ito-evening-jam", { score: 90 })),
      );
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(4);
      expect(await balance()).toBe(12250);
    });

    it("visit: only once the Player is at the target place", async () => {
      const cookie = await withLife();
      now = at(12);
      await moveTo("station:rajiv-chowk");
      await accept(cookie, "tourist-india-gate");
      expect(await (await complete(cookie, "tourist-india-gate")).json()).toMatchObject({ error: "wrong_place" });
      await moveTo("station:central-secretariat");
      const res = await complete(cookie, "tourist-india-gate");
      expect(res.status).toBe(200);
      expect(await balance()).toBe(12200);
    });

    it("act: counts each act on the server and needs the whole count, whatever the client claims", async () => {
      const cookie = await withLife("greater-kailash");
      now = at(8);
      const feed = () => call(cookie, "POST", "/quests/gk-stray-dogs-feed/act", { act: "feed", animal: "dog" });
      // Not taken on yet: nothing counts.
      expect((await feed()).status).toBe(409);
      await accept(cookie, "gk-stray-dogs-feed");
      expect(await (await feed()).json()).toMatchObject({ progress: 1, count: 3 });
      // The wrong act or animal does not count.
      const pet = await call(cookie, "POST", "/quests/gk-stray-dogs-feed/act", { act: "pet", animal: "dog" });
      expect(pet.status).toBe(409);
      expect(await (await feed()).json()).toMatchObject({ progress: 2 });
      expect(await (await complete(cookie, "gk-stray-dogs-feed", { count: 3 })).json()).toMatchObject({
        error: "not_enough",
      });
      // Progress survives a reload: it comes back with today's quests.
      const today = (await (await call(cookie, "GET", "/quests")).json()) as {
        quests: { questId: string; progress: number }[];
      };
      expect(today.quests.find((q) => q.questId === "gk-stray-dogs-feed")?.progress).toBe(2);
      await feed();
      expect(await (await feed()).json()).toMatchObject({ progress: 3 });
      expect((await complete(cookie, "gk-stray-dogs-feed")).status).toBe(200);
      expect((await feed()).status).toBe(409);
    });

    it("choice: only a right option", async () => {
      const cookie = await withLife();
      await moveTo("station:lajpat-nagar");
      await accept(cookie, "lajpat-parking-dispute");
      expect(await (await complete(cookie, "lajpat-parking-dispute", { choice: 1 })).json()).toMatchObject({
        error: "wrong_choice",
      });
      expect((await complete(cookie, "lajpat-parking-dispute", { choice: 3 })).status).toBe(200);
    });

    it("can be done again the next game day", async () => {
      const cookie = await withLife();
      await moveTo("station:ito");
      await accept(cookie, "ito-evening-jam");
      await complete(cookie, "ito-evening-jam", { score: 70 });
      now = at(18, 9);
      expect((await accept(cookie, "ito-evening-jam")).status).toBe(201);
      expect((await complete(cookie, "ito-evening-jam", { score: 70 })).status).toBe(200);
      expect(await balance()).toBe(12500);
    });
  });

  it("lists today's quests", async () => {
    const cookie = await withLife();
    await moveTo("station:ito");
    await accept(cookie, "ito-evening-jam");
    const body = (await (await call(cookie, "GET", "/quests")).json()) as {
      day: string;
      quests: { questId: string; status: string }[];
    };
    expect(body.day).toBe("2027-4-8");
    expect(body.quests).toMatchObject([{ questId: "ito-evening-jam", status: "accepted" }]);
    now = at(18, 9);
    expect(((await (await call(cookie, "GET", "/quests")).json()) as { quests: unknown[] }).quests).toEqual([]);
  });
});
