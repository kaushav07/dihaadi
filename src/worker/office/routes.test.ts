import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { gameToReal } from "../../shared/clock";
import { companies } from "../../shared/companies";
import { MANAGER_START, officeEventOn, santaOptions } from "../../shared/economy/office-life";
import { addGameDays } from "../../shared/jobs/game-time";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { jobs, lives, playerEconomy, playerItems, playerLocations } from "../db/schema";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
const infosus = companies.find((c) => c.id === "infosus");
if (!infosus) throw new Error("infosus missing");
/** A game date and time as a real instant. */
const at = (year: number, month: number, day: number, hour: number, minute = 0) =>
  gameToReal({ year, month, day, hour, minute });
// Tuesday 9 March 2027, half an hour into Infosus's 09:00 shift.
const START = at(2027, 3, 9, 9, 30);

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

function call(cookie: string, method: string, path: string, body?: unknown) {
  return app.request(
    `${BASE}/api${path}`,
    { method, headers: { ...json, cookie }, body: body === undefined ? undefined : JSON.stringify(body) },
    env,
  );
}

type View = {
  employed: boolean;
  theme: string;
  manager: { mood: number; label: string };
  streak: number;
  shift: { date: string; punched: string | null } | null;
  wfh: { allowance: number; used: number };
  season: string | null;
  selfReview: number | null;
  lunch: { name: string; share: number; answered: boolean } | null;
  santa: { budget: number; done: { got: string } | null } | null;
  event: { id: string; choices: { id: string }[]; answered: string | null } | null;
  error?: string;
  line?: string;
  balance?: number;
};

async function signIn(): Promise<string> {
  const res = await app.request(
    `${BASE}/api/auth/dev-login`,
    { method: "POST", headers: json, body: JSON.stringify({ name: "Asha" }) },
    env,
  );
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "laxmi-nagar" };
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  return cookie;
}

async function employed(): Promise<string> {
  const cookie = await signIn();
  await db.insert(jobs).values({
    playerId: "p1",
    companyId: "infosus",
    roleId: "software-engineer",
    level: "junior",
    title: "Systems Engineer",
    ctc: 400_000,
    workSchedule: infosus?.workSchedule as never,
    startedAt: new Date(at(2027, 2, 1, 9)),
    startedGameDate: "2027-02-01",
  });
  await get(cookie);
  await db.update(lives).set({ bankBalance: 50_000, txnNote: "Test top-up" }).where(eq(lives.playerId, "p1"));
  return cookie;
}

const goTo = (place: string) =>
  db
    .insert(playerLocations)
    .values({ playerId: "p1", place })
    .onConflictDoUpdate({ target: playerLocations.playerId, set: { place } });

async function get(cookie: string): Promise<View> {
  const res = await call(cookie, "GET", "/office");
  expect(res.status).toBe(200);
  return (await res.json()) as View;
}

async function post(cookie: string, path: string, body?: unknown) {
  const res = await call(cookie, "POST", `/office${path}`, body ?? {});
  return { status: res.status, body: (await res.json()) as View };
}

const balance = async () => (await db.select().from(lives).where(eq(lives.playerId, "p1")).get())?.bankBalance ?? 0;
const officeDoc = async () =>
  (await db.select().from(playerEconomy).where(eq(playerEconomy.playerId, "p1")).get())?.state.office;

describe("/api/office", () => {
  it("shows a Player without a Job no office", async () => {
    const cookie = await signIn();
    const v = await get(cookie);
    expect(v.employed).toBe(false);
    expect((await post(cookie, "/punch")).body.error).toBe("no_job");
  });

  it("shows the manager's mood, the shift and the office's building", async () => {
    const cookie = await employed();
    const v = await get(cookie);
    expect(v.employed).toBe(true);
    expect(v.theme).toBe("itpark");
    expect(v.manager.mood).toBe(MANAGER_START);
    expect(v.shift?.date).toBe("2027-03-09");
    expect(v.season).toBe("self-review");
  });

  it("punches in at the office only, once a day, on time or late", async () => {
    const cookie = await employed();
    expect((await post(cookie, "/punch")).status).toBe(403);
    await goTo("hub:noida-sector-62");
    const first = await post(cookie, "/punch");
    expect(first.status).toBe(201);
    expect(first.body.shift?.punched).toBe("on-time");
    expect(first.body.manager.mood).toBe(MANAGER_START + 1);
    expect((await post(cookie, "/punch")).body.error).toBe("already_punched");
    // Thursday (Wednesday is a festival holiday), punched in at 11: late.
    now = at(2027, 3, 11, 11);
    const late = await post(cookie, "/punch");
    expect(late.body.error).toBeUndefined();
    expect(late.body.shift?.punched).toBe("late");
    expect(late.body.streak).toBe(0);
  });

  it("refuses to punch in when there is no shift", async () => {
    const cookie = await employed();
    await goTo("hub:noida-sector-62");
    now = at(2027, 3, 9, 22);
    expect((await post(cookie, "/punch")).body.error).toBe("no_shift_now");
  });

  it("works from home within the allowance, and the manager minds past it", async () => {
    const cookie = await employed();
    await goTo("hub:noida-sector-62");
    expect((await post(cookie, "/wfh")).status).toBe(403);
    await goTo("home");
    const first = await post(cookie, "/wfh");
    expect(first.status).toBe(201);
    expect(first.body.wfh).toEqual({ allowance: 1, used: 1 });
    expect(first.body.manager.mood).toBe(MANAGER_START);
    now = at(2027, 3, 11, 9, 30);
    // (Work Items missed in between have already moved the mood; the WFH day costs 3 on top.)
    const mood = (await get(cookie)).manager.mood;
    const second = await post(cookie, "/wfh");
    expect(second.body.manager.mood).toBe(mood - 3);
  });

  it("takes the self-review in March only, once", async () => {
    const cookie = await employed();
    const r = await post(cookie, "/self-review", { rating: 4 });
    expect(r.status).toBe(201);
    expect(r.body.selfReview).toBe(4);
    expect((await post(cookie, "/self-review", { rating: 5 })).body.error).toBe("already_reviewed");
    expect((await post(cookie, "/self-review", { rating: 9 })).status).toBe(400);
  });

  it("splits the bill at a Friday team lunch, and lifts the manager's mood", async () => {
    const cookie = await employed();
    // The first Friday in March 2027 with a lunch for this Player.
    let friday = 0;
    for (const day of [5, 12, 19, 26]) {
      now = at(2027, 3, day, 13);
      if ((await get(cookie)).lunch) {
        friday = day;
        break;
      }
    }
    expect(friday).toBeGreaterThan(0);
    const before = await balance();
    const mood = (await get(cookie)).manager.mood;
    const r = await post(cookie, "/lunch", { go: true });
    expect(r.status).toBe(201);
    expect(r.body.lunch?.answered).toBe(true);
    expect(await balance()).toBe(before - (r.body.lunch?.share ?? 0));
    expect(r.body.manager.mood).toBe(mood + 4);
    expect((await post(cookie, "/lunch", { go: false })).body.error).toBe("already_answered");
  });

  it("refuses a lunch on a day with no invite", async () => {
    const cookie = await employed();
    expect((await post(cookie, "/lunch", { go: true })).body.error).toBe("no_lunch_today");
  });

  it("runs Secret Santa in December: pays for the gift and gets a funny one back", async () => {
    const cookie = await employed();
    now = at(2027, 12, 14, 12);
    const v = await get(cookie);
    expect(v.santa?.budget).toBe(500);
    const gift = santaOptions().at(-1);
    if (!gift) throw new Error("no gift");
    const before = await balance();
    const r = await post(cookie, "/santa", { itemId: gift.id });
    expect(r.status).toBe(201);
    expect(r.body.santa?.done?.got).toBeTruthy();
    const bag = await db.select().from(playerItems).where(eq(playerItems.source, "santa")).all();
    expect(bag).toHaveLength(1);
    expect(await balance()).toBe(before - gift.price);
    expect((await post(cookie, "/santa", { itemId: gift.id })).body.error).toBe("already_gifted");
  });

  it("refuses Secret Santa before December", async () => {
    const cookie = await employed();
    const gift = santaOptions()[0];
    expect((await post(cookie, "/santa", { itemId: gift?.id })).body.error).toBe("not_santa_season");
  });

  it("answers today's office event once", async () => {
    const cookie = await employed();
    // A workday in October with the Diwali party (or any event) for this Player.
    let found = false;
    for (let day = 1; day <= 31 && !found; day++) {
      const date = `2027-10-${String(day).padStart(2, "0")}`;
      if (!officeEventOn("p1", date)) continue;
      now = at(2027, 10, day, 11);
      const v = await get(cookie);
      if (!v.event) continue;
      found = true;
      const choice = v.event.choices[0]?.id;
      const r = await post(cookie, "/event", { choice });
      expect(r.status).toBe(201);
      expect(r.body.event?.answered).toBe(choice);
      expect(r.body.line).toBeTruthy();
      expect((await post(cookie, "/event", { choice })).body.error).toBe("already_answered");
    }
    expect(found).toBe(true);
  });

  it("lets missed Work Items sour the manager's mood", async () => {
    const cookie = await employed();
    const before = (await get(cookie)).manager.mood;
    expect((await officeDoc())?.workCountedTo).toBe(now);
    // Four game days of Work Items arrive and pass their deadlines untouched.
    now = addGameDays(now, 4);
    const after = await get(cookie);
    expect(after.manager.mood).toBeLessThan(before);
    expect((await officeDoc())?.workCountedTo).toBe(now);
  });
});
