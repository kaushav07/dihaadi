import { beforeEach, describe, expect, it } from "vitest";
import { addGameMinutes, gameToReal } from "../../shared/clock";
import { courseById, SELF_STUDY } from "../../shared/learning";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { playerLocations, playerNeeds } from "../db/schema";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
/** 10:00 on the World Clock: the institute is taking batches. */
const START = gameToReal({ year: 2027, month: 3, day: 4, hour: 10, minute: 0 });
const DSA = courseById("dsa-crash");
if (!DSA) throw new Error("dsa-crash course missing");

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
    newId: () => `s${++ids}`,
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

/** A Tier-3 B.Tech (DSA 3, ₹8,000) at Home in `areaId`. */
async function withLife(areaId = "laxmi-nagar", name = "Asha"): Promise<string> {
  const res = await call(null, "POST", "/auth/dev-login", { name });
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  const life = { degreeId: "btech-cse", collegeTierId: "tier-3", cityId: "delhi", areaId };
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  return cookie;
}

const idOf = async (cookie: string) => ((await (await call(cookie, "GET", "/auth/me")).json()) as { id: string }).id;
type LifeBody = { bankBalance: number; skills: Record<string, number>; playerId?: string };
const lifeOf = async (cookie: string) => (await (await call(cookie, "GET", "/life")).json()) as LifeBody;
type View = {
  institute: { here: boolean; openNow: boolean };
  session: { kind: string; skillId: string; endsAt: number } | null;
  learned: { skillId: string; from: number; to: number } | null;
  courses: { id: string; level: number; canLearn: boolean; done: number }[];
  selfStudy: { atHome: boolean; energyNow: number };
};
const view = async (cookie: string) => (await (await call(cookie, "GET", "/learning")).json()) as View;

describe("/api/learning", () => {
  it("needs a signed-in Player with a Life", async () => {
    expect((await call(null, "GET", "/learning")).status).toBe(401);
    const res = await call(null, "POST", "/auth/dev-login", { name: "NoLife" });
    const cookie = (res.headers.getSetCookie()[0] ?? "").split(";")[0] ?? "";
    expect((await call(cookie, "GET", "/learning")).status).toBe(404);
  });

  it("sells a course at the Laxmi Nagar institute and teaches it once its time is up", async () => {
    const cookie = await withLife();
    const before = await lifeOf(cookie);
    expect((await view(cookie)).institute).toEqual(expect.objectContaining({ here: true, openNow: true }));

    const res = await call(cookie, "POST", "/learning/enrol", { courseId: DSA.id });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { bankBalance: number }).bankBalance).toBe(before.bankBalance - DSA.fee);
    // Not yet: the batch takes game hours.
    expect((await view(cookie)).session?.skillId).toBe("dsa");
    expect((await lifeOf(cookie)).skills.dsa).toBe(3);
    // One thing at a time.
    expect((await call(cookie, "POST", "/learning/enrol", { courseId: "spoken-english" })).status).toBe(409);
    expect((await lifeOf(cookie)).bankBalance).toBe(before.bankBalance - DSA.fee);

    now = addGameMinutes(START, DSA.hours * 60);
    const done = await view(cookie);
    expect(done.session).toBeNull();
    expect(done.learned).toEqual(expect.objectContaining({ skillId: "dsa", from: 3, to: 4 }));
    expect(done.courses.find((c) => c.id === DSA.id)).toEqual(expect.objectContaining({ level: 4, done: 1 }));
    expect((await lifeOf(cookie)).skills.dsa).toBe(4);
    // Read again: it never teaches twice.
    expect((await view(cookie)).learned).toBeNull();
    expect((await lifeOf(cookie)).skills.dsa).toBe(4);
    // DSA 4 is as far as a crash course goes.
    expect((await call(cookie, "POST", "/learning/enrol", { courseId: DSA.id })).status).toBe(409);
  });

  it("keeps the Player in class while a course runs, until it ends or they walk out", async () => {
    const cookie = await withLife();
    const before = await lifeOf(cookie);
    expect((await call(cookie, "POST", "/learning/enrol", { courseId: DSA.id })).status).toBe(201);
    const travel = () => call(cookie, "POST", "/travel", { to: { kind: "hub", id: "cyber-city" } });
    const blocked = await travel();
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toEqual(expect.objectContaining({ error: "in_class", course: DSA.name }));
    expect(
      ((await (await call(cookie, "POST", "/gigs/online", { app: "zwiggy-partner" })).json()) as { error?: string })
        .error,
    ).toBe("in_class");

    const out = await call(cookie, "POST", "/learning/cancel");
    expect(out.status).toBe(200);
    expect((await view(cookie)).session).toBeNull();
    // Walking out teaches nothing and keeps the fee.
    const after = await lifeOf(cookie);
    expect(after.skills.dsa).toBe(3);
    expect(after.bankBalance).toBe(before.bankBalance - DSA.fee);
    expect((await call(cookie, "POST", "/learning/cancel")).status).toBe(409);
    expect(((await (await travel()).json()) as { error?: string }).error).not.toBe("in_class");
  });

  it("lets the Player go once the class is over", async () => {
    const cookie = await withLife();
    expect((await call(cookie, "POST", "/learning/enrol", { courseId: DSA.id })).status).toBe(201);
    now = addGameMinutes(START, DSA.hours * 60);
    const res = await call(cookie, "POST", "/travel", { to: { kind: "hub", id: "cyber-city" } });
    expect(((await res.json()) as { error?: string }).error).not.toBe("in_class");
    expect((await call(cookie, "POST", "/learning/cancel")).status).toBe(409);
  });

  it("refuses a course away from the institute, out of hours, or without the fees", async () => {
    const away = await withLife("dwarka", "Dev");
    const res = await call(away, "POST", "/learning/enrol", { courseId: DSA.id });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "not_at_institute" });

    const cookie = await withLife("laxmi-nagar", "Meena");
    now = gameToReal({ year: 2027, month: 3, day: 4, hour: 22, minute: 0 });
    expect(await (await call(cookie, "POST", "/learning/enrol", { courseId: DSA.id })).json()).toEqual({
      error: "closed",
    });
    now = START;
    expect((await call(cookie, "POST", "/learning/enrol", { courseId: "nope" })).status).toBe(404);
    // Spend down to less than the fee.
    for (const [i, id] of ["core-java", "web-dev", "manual-testing"].entries()) {
      now = gameToReal({ year: 2027, month: 3, day: 5 + i, hour: 10, minute: 0 });
      expect((await call(cookie, "POST", "/learning/enrol", { courseId: id })).status).toBe(201);
    }
    now = gameToReal({ year: 2027, month: 3, day: 9, hour: 10, minute: 0 });
    const left = (await lifeOf(cookie)).bankBalance;
    expect(left).toBeLessThan(DSA.fee);
    const broke = await call(cookie, "POST", "/learning/enrol", { courseId: DSA.id });
    expect(broke.status).toBe(402);
    expect((await lifeOf(cookie)).bankBalance).toBe(left);
  });

  it("takes the fees once when two enrolments race", async () => {
    const cookie = await withLife("laxmi-nagar", "Twin");
    const before = (await lifeOf(cookie)).bankBalance;
    const results = await Promise.all([
      call(cookie, "POST", "/learning/enrol", { courseId: DSA.id }),
      call(cookie, "POST", "/learning/enrol", { courseId: "spoken-english" }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const paid = (await lifeOf(cookie)).bankBalance;
    expect([before - DSA.fee, before - (courseById("spoken-english")?.fee ?? 0)]).toContain(paid);
  });

  it("enrols from Laxmi Nagar metro station too", async () => {
    const cookie = await withLife("dwarka", "Ravi");
    const id = await idOf(cookie);
    await db.insert(playerLocations).values({ playerId: id, place: "station:laxmi-nagar" } as never);
    expect((await call(cookie, "POST", "/learning/enrol", { courseId: "spoken-english" })).status).toBe(201);
  });

  it("self-studies at home for Energy, slower than a course", async () => {
    const cookie = await withLife("dwarka", "Kiran");
    const energy = (await view(cookie)).selfStudy.energyNow;
    const res = await call(cookie, "POST", "/learning/self-study", { skillId: "testing" });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { needs: { energy: number } }).needs.energy).toBe(energy - SELF_STUDY.energy);
    expect((await call(cookie, "POST", "/learning/self-study", { skillId: "dsa" })).status).toBe(409);
    now = addGameMinutes(START, SELF_STUDY.hours * 60);
    expect((await view(cookie)).learned).toEqual(expect.objectContaining({ skillId: "testing", from: 0, to: 0.25 }));
    expect((await lifeOf(cookie)).skills.testing).toBe(0.25);
    expect((await call(cookie, "POST", "/learning/self-study", { skillId: "astrology" })).status).toBe(400);
  });

  it("refuses self-study when too tired, or past what free videos teach", async () => {
    const cookie = await withLife("dwarka", "Sunil");
    const id = await idOf(cookie);
    await db
      .insert(playerNeeds)
      .values({ playerId: id, bhookh: 80, energy: 10, updatedAt: new Date(now), seenAt: new Date(now) });
    expect(await (await call(cookie, "POST", "/learning/self-study", { skillId: "testing" })).json()).toEqual(
      expect.objectContaining({ error: "too_tired" }),
    );
    // DSA 3 already: the videos teach up to 3.
    expect(await (await call(cookie, "POST", "/learning/self-study", { skillId: "dsa" })).json()).toEqual({
      error: "too_advanced",
    });
  });
});
