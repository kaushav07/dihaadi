import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { startOfGameDay, startOfGameMonth } from "../../shared/clock";
import { companies } from "../../shared/companies";
import { withMood } from "../../shared/economy/mood";
import { newEconomy } from "../../shared/economy/state";
import { gameDateKey } from "../../shared/jobs/game-time";
import { roles } from "../../shared/roles";
import { skills as allSkills } from "../../shared/skills";
import { workItemsBetween } from "../../shared/work/generate";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { jobs, lives, playerAchievements, playerEconomy, workCompletions } from "../db/schema";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
const JOB_START = startOfGameMonth(2027, 4);
const DAY_MS = startOfGameDay(2027, 4, 2) - startOfGameDay(2027, 4, 1);

let db: Db;
let app: ReturnType<typeof createApp>;
let now: number;
let ids = 0;

beforeEach(() => {
  db = createTestDb();
  now = startOfGameDay(2027, 4, 9) + DAY_MS / 2;
  ids = 0;
  app = createApp({
    presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
    identify: async () => null,
    db: () => db,
    oauth: () => null,
    now: () => now,
    newId: () => `p${++ids}`,
  });
});

async function signIn(name: string): Promise<{ cookie: string; id: string }> {
  const res = await app.request(
    `${BASE}/api/auth/dev-login`,
    { method: "POST", headers: json, body: JSON.stringify({ name }) },
    env,
  );
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const body = (await res.json()) as { id?: string; player?: { id: string } };
  return { cookie: header.split(";")[0] ?? "", id: body.id ?? body.player?.id ?? "" };
}

function api(cookie: string | null, method: string, path: string, body?: unknown) {
  return app.request(
    `${BASE}/api/work${path}`,
    {
      method,
      headers: { ...json, ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
}

async function createLife(cookie: string) {
  const res = await app.request(
    `${BASE}/api/life`,
    {
      method: "POST",
      headers: { ...json, cookie },
      body: JSON.stringify({ degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "laxmi-nagar" }),
    },
    env,
  );
  expect(res.status).toBe(201);
}

async function giveJob(playerId: string, companyId = "infosus", roleId = "software-engineer") {
  const company = companies.find((c) => c.id === companyId);
  if (!company) throw new Error(companyId);
  await db.insert(jobs).values({
    playerId,
    companyId,
    roleId,
    level: "junior",
    title: "Systems Engineer",
    ctc: 400000,
    workSchedule: company.workSchedule,
    startedAt: new Date(JOB_START),
    startedGameDate: gameDateKey(JOB_START),
  });
}

type Item = { id: string; status: string; urgency: string; deadlineAt: number; arrivesAt: number; result: unknown };
async function items(cookie: string): Promise<Item[]> {
  const res = await api(cookie, "GET", "/items");
  expect(res.status).toBe(200);
  return ((await res.json()) as { items: Item[] }).items;
}

async function worker() {
  const { cookie, id } = await signIn("Asha");
  await createLife(cookie);
  await giveJob(id);
  return { cookie, id };
}

describe("access", () => {
  it("needs a session, a Life and a Job", async () => {
    expect((await api(null, "GET", "/items")).status).toBe(401);
    const { cookie, id } = await signIn("Asha");
    expect((await api(cookie, "GET", "/items")).status).toBe(404);
    await createLife(cookie);
    const res = await api(cookie, "GET", "/items");
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: string }).error).toBe("no_job");
    await giveJob(id);
    expect((await api(cookie, "GET", "/items")).status).toBe(200);
    expect((await api(cookie, "GET", "/summary")).status).toBe(200);
  });
});

describe("fresher Roles", () => {
  for (const roleId of ["bpo-support", "qa-tester", "data-entry"]) {
    it(`a ${roleId} Job gets its own Work Items and Approach wording`, async () => {
      const { cookie, id } = await signIn("Asha");
      await createLife(cookie);
      await giveJob(id, "infosus", roleId);
      const res = await api(cookie, "GET", "/items");
      const body = (await res.json()) as { items: { id: string; title: string }[]; approaches: { label: string }[] };
      const own = new Set(roles.find((r) => r.id === roleId)?.workItems.map((w) => w.title));
      expect(body.items.length).toBeGreaterThan(0);
      for (const item of body.items) expect(own).toContain(item.title);
      expect(body.approaches.map((a) => a.label)).not.toContain("Do it properly");

      const open = body.items.find((i) => (i as { status?: string }).status === "open");
      const done = await api(cookie, "POST", `/items/${open?.id}/complete`, { approachId: "quick-hack" });
      expect(done.status).toBe(200);
      const line = ((await done.json()) as { line: string }).line;
      const text = roles.find((r) => r.id === roleId)?.approachText?.["quick-hack"]?.outcomes;
      expect([...(text?.great ?? []), ...(text?.ok ?? []), ...(text?.sloppy ?? [])]).toContain(line);
    });
  }
});

describe("GET /items", () => {
  it("lists arrived items with status and writes nothing", async () => {
    const { cookie } = await worker();
    const list = await items(cookie);
    expect(list.length).toBeGreaterThan(3);
    for (const item of list) {
      expect(item.arrivesAt).toBeLessThanOrEqual(now);
      expect(["open", "missed"]).toContain(item.status);
      expect(item.status === "missed").toBe(item.deadlineAt <= now);
    }
    expect(await db.select().from(workCompletions)).toHaveLength(0);
  });

  it("brings no items on a week-off", async () => {
    const { cookie } = await worker();
    now = startOfGameDay(2027, 4, 4) + 1000; // a Sunday, Infosus's week-off, only older items are listed
    const sundayItems = (await items(cookie)).filter((i) => i.arrivesAt >= startOfGameDay(2027, 4, 4));
    expect(sundayItems).toEqual([]);
  });

  it("is stable between requests", async () => {
    const { cookie } = await worker();
    expect(await items(cookie)).toEqual(await items(cookie));
  });
});

async function firstOpen(cookie: string): Promise<Item> {
  const open = (await items(cookie)).find((i) => i.status === "open");
  if (!open) throw new Error("no open item");
  return open;
}

describe("POST /items/:id/complete", () => {
  it("scores the item, raises Skills, writes the completion and returns the result", async () => {
    const { cookie, id } = await worker();
    const item = await firstOpen(cookie);
    const before = (await db.select().from(lives).where(eq(lives.playerId, id)).get())?.skills ?? {};
    const res = await api(cookie, "POST", `/items/${item.id}/complete`, { approachId: "by-the-book" });
    expect(res.status).toBe(200);
    const result = (await res.json()) as {
      quality: number;
      outcome: string;
      line: string;
      gains: { id: string; gain: number; level: number }[];
    };
    expect(result.quality).toBeGreaterThanOrEqual(0);
    expect(result.line.length).toBeGreaterThan(0);
    const rows = await db.select().from(workCompletions);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ itemId: item.id, quality: result.quality, outcome: result.outcome });
    const after = (await db.select().from(lives).where(eq(lives.playerId, id)).get())?.skills ?? {};
    expect(result.gains.length).toBeGreaterThan(0);
    for (const g of result.gains) {
      expect(after[g.id]).toBe(g.level);
      expect(g.level).toBeGreaterThan(before[g.id] ?? 0);
    }
    const listed = (await items(cookie)).find((i) => i.id === item.id);
    expect(listed?.status).toBe("done");
    expect(listed?.result).toMatchObject({ quality: result.quality });
  });

  it("does the work 5% better in a great mood", async () => {
    const run = async (mood: number | null) => {
      db = createTestDb();
      ids = 0;
      const { cookie, id } = await worker();
      if (mood !== null) {
        const state = { ...newEconomy(), mood: { value: mood, at: now } };
        await db.insert(playerEconomy).values({ playerId: id, state, rev: "r" });
      }
      const item = await firstOpen(cookie);
      const res = await api(cookie, "POST", `/items/${item.id}/complete`, { approachId: "by-the-book" });
      return (await res.json()) as { quality: number; moodFactor: number };
    };
    const plain = await run(null);
    const happy = await run(95);
    const low = await run(10);
    expect(plain.moodFactor).toBe(1);
    expect(happy).toEqual({ ...happy, moodFactor: 1.05, quality: withMood(plain.quality, 95) });
    expect(low).toEqual({ ...low, moodFactor: 0.95, quality: withMood(plain.quality, 10) });
  });

  it("rejects an unknown item, a future item, a bad approach and a bad body", async () => {
    const { cookie } = await worker();
    const item = await firstOpen(cookie);
    expect((await api(cookie, "POST", "/items/2027-04-02.99.abc/complete", { approachId: "by-the-book" })).status).toBe(
      404,
    );
    expect((await api(cookie, "POST", `/items/${item.id}/complete`, { approachId: "nope" })).status).toBe(400);
    expect((await api(cookie, "POST", `/items/${item.id}/complete`, {})).status).toBe(400);
    now = item.arrivesAt - 1;
    expect((await api(cookie, "POST", `/items/${item.id}/complete`, { approachId: "by-the-book" })).status).toBe(404);
    expect(await db.select().from(workCompletions)).toHaveLength(0);
  });

  it("rejects an item that is already done and does not change Skills twice", async () => {
    const { cookie, id } = await worker();
    const item = await firstOpen(cookie);
    await api(cookie, "POST", `/items/${item.id}/complete`, { approachId: "quick-hack" });
    const skills = (await db.select().from(lives).where(eq(lives.playerId, id)).get())?.skills;
    const again = await api(cookie, "POST", `/items/${item.id}/complete`, { approachId: "by-the-book" });
    expect(again.status).toBe(409);
    expect((await db.select().from(lives).where(eq(lives.playerId, id)).get())?.skills).toEqual(skills);
    expect(await db.select().from(workCompletions)).toHaveLength(1);
  });

  it("rejects an item past its deadline", async () => {
    const { cookie } = await worker();
    const item = await firstOpen(cookie);
    now = item.deadlineAt;
    const res = await api(cookie, "POST", `/items/${item.id}/complete`, { approachId: "by-the-book" });
    expect(res.status).toBe(410);
    expect(await db.select().from(workCompletions)).toHaveLength(0);
  });

  it("keeps each Player's completions their own, even when item ids line up", async () => {
    const asha = await worker();
    const ravi = await signIn("Ravi");
    await createLife(ravi.cookie);
    await giveJob(ravi.id);
    // Rosters are seeded per Player, so pick an item that is open for both.
    const raviOpen = new Set((await items(ravi.cookie)).filter((i) => i.status === "open").map((i) => i.id));
    const item = (await items(asha.cookie)).find((i) => i.status === "open" && raviOpen.has(i.id));
    if (!item) throw new Error("no item open for both Players");
    expect((await api(ravi.cookie, "POST", `/items/${item.id}/complete`, { approachId: "by-the-book" })).status).toBe(
      200,
    );
    expect((await items(asha.cookie)).find((i) => i.id === item.id)?.status).toBe("open");
    const rows = await db.select().from(workCompletions);
    expect(rows.map((r) => r.playerId)).toEqual([ravi.id]);
  });

  it("keeps both Skill gains when two items are finished at the same moment", async () => {
    const { cookie, id } = await worker();
    const open = (await items(cookie)).filter((i) => i.status === "open");
    if (open.length < 2) throw new Error("need two open items");
    const before = (await db.select().from(lives).where(eq(lives.playerId, id)).get())?.skills ?? {};
    const results = await Promise.all(
      open.slice(0, 2).map(async (item) => {
        const res = await api(cookie, "POST", `/items/${item.id}/complete`, { approachId: "by-the-book" });
        expect(res.status).toBe(200);
        return (await res.json()) as { gains: { id: string; gain: number }[] };
      }),
    );
    const after = (await db.select().from(lives).where(eq(lives.playerId, id)).get())?.skills ?? {};
    const total = new Map<string, number>();
    for (const r of results) for (const g of r.gains) total.set(g.id, (total.get(g.id) ?? 0) + g.gain);
    expect(total.size).toBeGreaterThan(0);
    for (const [skill, gain] of total) expect(after[skill]).toBeCloseTo((before[skill] ?? 0) + gain, 2);
  });

  it("does not overwrite a Skill that grew while the item was being scored", async () => {
    const { cookie, id } = await worker();
    const item = await firstOpen(cookie);
    // A course finishes for the Player in the middle of the request: right when the completion is written.
    const real = db;
    let bumped = false;
    db = new Proxy(real, {
      get(target, prop, receiver) {
        if (prop !== "insert") return Reflect.get(target, prop, receiver);
        return (table: unknown) => {
          if (table === workCompletions && !bumped) {
            bumped = true;
            void real
              .update(lives)
              .set({ skills: sql`json_set(${lives.skills}, '$."leadership"', 7)` })
              .where(eq(lives.playerId, id))
              .then(() => undefined);
          }
          return target.insert(table as typeof workCompletions);
        };
      },
    });
    const res = await api(cookie, "POST", `/items/${item.id}/complete`, { approachId: "by-the-book" });
    db = real;
    expect(res.status).toBe(200);
    expect(bumped).toBe(true);
    const after = (await db.select().from(lives).where(eq(lives.playerId, id)).get())?.skills ?? {};
    expect(after.leadership).toBe(7);
  });

  it("keeps Skills at their maxLevel", async () => {
    const { cookie, id } = await worker();
    const item = await firstOpen(cookie);
    const maxed = Object.fromEntries(allSkills.map((s) => [s.id, s.maxLevel]));
    await db.update(lives).set({ skills: maxed }).where(eq(lives.playerId, id));
    await api(cookie, "POST", `/items/${item.id}/complete`, { approachId: "by-the-book" });
    expect((await db.select().from(lives).where(eq(lives.playerId, id)).get())?.skills).toEqual(maxed);
  });

  it("awards Achievements once, and reports them only when new", async () => {
    const { cookie, id } = await worker();
    const strong = Object.fromEntries(allSkills.map((s) => [s.id, s.maxLevel]));
    await db.update(lives).set({ skills: strong }).where(eq(lives.playerId, id));
    const earned: string[] = [];
    // Find items whose result is flawless with maxed Skills and the careful approach, over many days.
    const templates = roles.find((r) => r.id === "software-engineer")?.workItems ?? [];
    const ctx = {
      playerId: id,
      jobStartedAt: JOB_START,
      schedule: companies.find((c) => c.id === "infosus")?.workSchedule as never,
      templates,
    };
    const candidates = workItemsBetween(ctx, JOB_START, JOB_START + 3 * DAY_MS * 30);
    let count = 0;
    for (const item of candidates) {
      if (item.urgency === "critical") continue;
      now = item.arrivesAt + 1000;
      const res = await api(cookie, "POST", `/items/${item.id}/complete`, { approachId: "by-the-book" });
      if (res.status !== 200) continue;
      const body = (await res.json()) as { quality: number; achievements: { id: string }[] };
      for (const a of body.achievements) earned.push(a.id);
      if (++count >= 8) break;
    }
    expect(count).toBeGreaterThan(0);
    const stored = (await db.select().from(playerAchievements)).map((a) => a.achievementId);
    expect(new Set(stored).size).toBe(stored.length);
    expect(earned.sort()).toEqual(stored.sort());
    expect(stored).toContain("flawless-delivery");
  });
});

describe("GET /summary", () => {
  it("counts done and missed this game month as the clock moves", async () => {
    const { cookie } = await worker();
    const open = await firstOpen(cookie);
    await api(cookie, "POST", `/items/${open.id}/complete`, { approachId: "by-the-book" });
    const summary = async () =>
      (await (await api(cookie, "GET", "/summary")).json()) as {
        month: string;
        arrived: number;
        done: number;
        missed: number;
        open: number;
      };
    const early = await summary();
    expect(early.month).toBe("2027-04");
    expect(early.done).toBe(1);
    expect(early.done + early.missed + early.open).toBe(early.arrived);
    now += DAY_MS * 8;
    const later = await summary();
    expect(later.missed).toBeGreaterThan(early.missed);
    expect(later.done).toBe(1);
    now += DAY_MS * 4;
    expect((await summary()).missed).toBeGreaterThanOrEqual(later.missed);
  });
});
