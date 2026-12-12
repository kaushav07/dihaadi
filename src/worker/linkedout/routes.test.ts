import { beforeEach, describe, expect, it } from "vitest";
import { REAL_DAY_MS, WORLD_EPOCH_REAL_MS } from "../../shared/clock";
import { companies } from "../../shared/companies";
import { gameDateKey } from "../../shared/jobs/game-time";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { jobs, playerAchievements, socialClaims } from "../db/schema";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };

let db: Db;
let app: ReturnType<typeof createApp>;
const env = { DEV_LOGIN: "1" } as unknown as Env;
const NOW = WORLD_EPOCH_REAL_MS;

beforeEach(() => {
  db = createTestDb();
  let ids = 0;
  app = createApp({
    presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
    identify: async () => null,
    db: () => db,
    oauth: () => null,
    now: () => NOW,
    newId: () => `p${++ids}`,
  });
});

async function signIn(name: string): Promise<string> {
  const res = await app.request(
    `${BASE}/api/auth/dev-login`,
    { method: "POST", headers: json, body: JSON.stringify({ name }) },
    env,
  );
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  return header.split(";")[0] ?? "";
}

function api(cookie: string | null, method: string, path: string, body?: unknown) {
  return app.request(
    `${BASE}/api/linkedout${path}`,
    {
      method,
      headers: { ...json, ...(cookie ? { cookie } : {}) },
      body: body === undefined || method === "GET" ? undefined : JSON.stringify(body),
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

/** Starts a Job one real day (one game month) ago, as accepting an Offer would. */
async function giveJob(playerId: string, companyId: string) {
  const company = companies.find((c) => c.id === companyId);
  if (!company) throw new Error(companyId);
  await db.insert(jobs).values({
    playerId,
    companyId,
    roleId: "software-engineer",
    level: "junior",
    title: "Systems Engineer",
    ctc: 400000,
    workSchedule: company.workSchedule,
    startedAt: new Date(NOW - REAL_DAY_MS),
    startedGameDate: gameDateKey(NOW - REAL_DAY_MS),
  });
}

const aspiring = {
  templateId: "aspiring",
  values: { role: "growth-hacker", college: "iit-ask-me", year: "2024" },
};

describe("/api/linkedout auth", () => {
  it("rejects unauthenticated requests", async () => {
    for (const [method, path] of [
      ["GET", "/me"],
      ["PATCH", "/me"],
      ["GET", "/players/p1"],
      ["GET", "/search?q=a"],
    ] as const) {
      expect((await api(null, method, path, {})).status, `${method} ${path}`).toBe(401);
    }
  });
});

describe("GET /me", () => {
  it("shows a Fresher with the default headline and no Skills before a Life", async () => {
    const cookie = await signIn("Asha");
    const res = await api(cookie, "GET", "/me");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: "p1",
      name: "Asha",
      avatarUrl: null,
      counts: { connections: 0, followers: 0 },
      relationship: null,
      openToWork: false,
      headline: { text: "Fresher | Open to opportunities", templateId: null, values: {} },
      title: null,
      titles: [],
      scripted: null,
      currentJob: null,
      tenure: { totalDays: 0, months: 0, label: "Fresher", byCompany: {} },
      skills: [],
      achievements: [],
    });
  });

  it("lists Skills from the Life with levels, highest first", async () => {
    const cookie = await signIn("Asha");
    await createLife(cookie);
    const view = (await (await api(cookie, "GET", "/me")).json()) as { skills: { id: string; level: number }[] };
    expect(view.skills[0]).toMatchObject({ id: "dsa", name: "DSA", level: 5, maxLevel: 10 });
    const levels = view.skills.map((s) => s.level);
    expect(levels).toEqual([...levels].sort((a, b) => b - a));
  });

  it("lists earned Achievements with their definitions", async () => {
    const cookie = await signIn("Asha");
    await db.insert(playerAchievements).values([
      { playerId: "p1", achievementId: "first-job", earnedAt: new Date(2) },
      { playerId: "p1", achievementId: "profile-created", earnedAt: new Date(1) },
      { playerId: "p1", achievementId: "removed-from-data", earnedAt: new Date(3) },
    ]);
    const view = (await (await api(cookie, "GET", "/me")).json()) as { achievements: { id: string; name: string }[] };
    expect(view.achievements.map((a) => a.id)).toEqual(["profile-created", "first-job"]);
    expect(view.achievements[0]?.name).toBe("Joined LinkedOut");
  });
});

describe("PATCH /me", () => {
  it("sets the headline from a template and values", async () => {
    const cookie = await signIn("Asha");
    const res = await api(cookie, "PATCH", "/me", aspiring);
    expect(res.status).toBe(200);
    const view = (await res.json()) as { headline: unknown };
    expect(view.headline).toEqual({
      text: "Aspiring Growth Hacker | Open to opportunities | Some IIT (ask me which) '2024",
      templateId: "aspiring",
      values: aspiring.values,
    });
    // Changing it again replaces the old one.
    await api(cookie, "PATCH", "/me", {
      templateId: "passionate",
      values: { vibe: "dreamer", role: "product-manager", mantra: "chai" },
    });
    const again = (await (await api(cookie, "GET", "/me")).json()) as { headline: { templateId: string } };
    expect(again.headline.templateId).toBe("passionate");
  });

  it("drops values the template does not use", async () => {
    const cookie = await signIn("Asha");
    const res = await api(cookie, "PATCH", "/me", {
      templateId: "aspiring",
      values: { ...aspiring.values, mantra: "chai" },
    });
    const view = (await res.json()) as { headline: { values: Record<string, string> } };
    expect(view.headline.values).toEqual(aspiring.values);
  });

  it("rejects bad bodies, unknown templates and unknown or missing values", async () => {
    const cookie = await signIn("Asha");
    expect((await api(cookie, "PATCH", "/me", { templateId: "aspiring" })).status).toBe(400);
    expect((await api(cookie, "PATCH", "/me", { templateId: "nope", values: {} })).status).toBe(400);
    expect(
      (await api(cookie, "PATCH", "/me", { ...aspiring, values: { ...aspiring.values, role: "ceo" } })).status,
    ).toBe(400);
    expect(
      (await api(cookie, "PATCH", "/me", { templateId: "aspiring", values: { role: "growth-hacker" } })).status,
    ).toBe(400);
    // Free text is not accepted as a value.
    expect(
      (await api(cookie, "PATCH", "/me", { ...aspiring, values: { ...aspiring.values, role: "My own title" } })).status,
    ).toBe(400);
  });
});

describe("PUT /me/title", () => {
  it("shows a Dilli Diary badge title on the profile once its reward is claimed", async () => {
    const asha = await signIn("Asha");
    const ravi = await signIn("Ravi");
    await createLife(asha);
    expect((await api(asha, "PUT", "/me/title", { badgeId: "mall-hopper" })).status).toBe(409);
    expect((await api(asha, "PUT", "/me/title", { badgeId: "no-such-badge" })).status).toBe(404);
    expect((await api(asha, "PUT", "/me/title", { badgeId: 7 })).status).toBe(400);

    await db
      .insert(socialClaims)
      .values({ playerId: "p1", claimId: "badge:mall-hopper", reward: 300, claimedAt: new Date(NOW) });
    const mine = (await (await api(asha, "GET", "/me")).json()) as { titles: { badgeId: string; text: string }[] };
    expect(mine.titles).toEqual([{ badgeId: "mall-hopper", text: "Mall Hopper" }]);

    const res = await api(asha, "PUT", "/me/title", { badgeId: "mall-hopper" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ title: { badgeId: "mall-hopper", text: "Mall Hopper" } });
    // Others see it too, but not the list to choose from.
    const seen = (await (await api(ravi, "GET", "/players/p1")).json()) as Record<string, unknown>;
    expect(seen.title).toEqual({ badgeId: "mall-hopper", text: "Mall Hopper" });
    expect(seen.titles).toBeUndefined();

    const cleared = await api(asha, "PUT", "/me/title", { badgeId: null });
    expect(await cleared.json()).toMatchObject({ title: null });
  });
});

describe("GET /players/:id", () => {
  it("shows another Player's profile", async () => {
    const asha = await signIn("Asha");
    const ravi = await signIn("Ravi");
    await createLife(asha);
    await api(asha, "PATCH", "/me", aspiring);
    const res = await api(ravi, "GET", "/players/p1");
    expect(res.status).toBe(200);
    const view = (await res.json()) as Record<string, unknown>;
    expect(view).toMatchObject({
      id: "p1",
      name: "Asha",
      scripted: null,
      currentJob: null,
      tenure: { label: "Fresher" },
      headline: { templateId: "aspiring" },
    });
    expect(Object.keys(view).sort()).toEqual(
      [
        "achievements",
        "avatarUrl",
        "counts",
        "currentJob",
        "headline",
        "id",
        "name",
        "openToWork",
        "relationship",
        "scripted",
        "skills",
        "tenure",
        "title",
      ].sort(),
    );
  });

  it("shows the current Job and Tenure, with CTC only to its own Player", async () => {
    const asha = await signIn("Asha");
    const ravi = await signIn("Ravi");
    await createLife(asha);
    await giveJob("p1", "infosus");
    const own = (await (await api(asha, "GET", "/me")).json()) as Record<string, unknown>;
    expect(own.currentJob).toMatchObject({ companyId: "infosus", companyName: "Infosus", title: "Systems Engineer" });
    expect(own.currentJob).toHaveProperty("ctc", 400000);
    // One real day is one game month: 31 game days of December.
    expect(own.tenure).toEqual({ totalDays: 31, months: 1, label: "1 mo", byCompany: { infosus: 31 } });
    const other = (await (await api(ravi, "GET", "/players/p1")).json()) as Record<string, unknown>;
    expect(other.currentJob).toMatchObject({ companyId: "infosus", level: "junior" });
    expect(other.currentJob).not.toHaveProperty("ctc");
  });

  it("shows the Job's title as the default headline once the Player has a Job", async () => {
    const asha = await signIn("Asha");
    await createLife(asha);
    await giveJob("p1", "infosus");
    const own = (await (await api(asha, "GET", "/me")).json()) as { headline: { text: string } };
    expect(own.headline.text).toBe("Systems Engineer @ Infosus");
  });

  it("is 404 for an unknown Player", async () => {
    const cookie = await signIn("Asha");
    expect((await api(cookie, "GET", "/players/nobody")).status).toBe(404);
  });
});

describe("GET /search", () => {
  it("matches names by prefix, ignoring case, in name order", async () => {
    const cookie = await signIn("Rohan");
    await signIn("ravi");
    await signIn("Rahul");
    await signIn("Asha");
    const res = await api(cookie, "GET", "/search?q=RA");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { players: { name: string }[]; nextCursor: string | null };
    expect(body.players.map((p) => p.name)).toEqual(["Rahul", "ravi"]);
    expect(body.nextCursor).toBeNull();
    // A prefix, not a substring, and wildcards are plain characters.
    const sub = (await (await api(cookie, "GET", "/search?q=han")).json()) as { players: unknown[] };
    expect(sub.players).toEqual([]);
    const wild = (await (await api(cookie, "GET", "/search?q=%25")).json()) as { players: unknown[] };
    expect(wild.players).toEqual([]);
  });

  it("pages through results 20 at a time", async () => {
    const cookie = await signIn("Pooja 00");
    for (let i = 1; i < 25; i++) await signIn(`Pooja ${String(i).padStart(2, "0")}`);
    const first = (await (await api(cookie, "GET", "/search?q=pooja")).json()) as {
      players: { name: string }[];
      nextCursor: string | null;
    };
    expect(first.players).toHaveLength(20);
    expect(first.nextCursor).not.toBeNull();
    const second = (await (
      await api(cookie, "GET", `/search?q=pooja&after=${encodeURIComponent(first.nextCursor as string)}`)
    ).json()) as { players: { name: string }[]; nextCursor: string | null };
    expect(second.players.map((p) => p.name)).toEqual(["Pooja 20", "Pooja 21", "Pooja 22", "Pooja 23", "Pooja 24"]);
    expect(second.nextCursor).toBeNull();
  });

  it("filters by the Company of the current Job", async () => {
    const asha = await signIn("Asha");
    const ravi = await signIn("Ravi");
    await signIn("Rahul");
    await createLife(asha);
    await createLife(ravi);
    await giveJob("p1", "infosus");
    await giveJob("p2", "toggle");
    const names = async (query: string) =>
      ((await (await api(asha, "GET", `/search?${query}`)).json()) as { players: { name: string }[] }).players.map(
        (p) => p.name,
      );
    expect(await names("company=infosus")).toEqual(["Asha"]);
    expect(await names("company=toggle&q=r")).toEqual(["Ravi"]);
    expect(await names("company=toggle&q=a")).toEqual([]);
    expect(await names("company=zomatoe")).toEqual([]);
  });

  it("rejects an empty or too long query and a bad cursor", async () => {
    const cookie = await signIn("Asha");
    expect((await api(cookie, "GET", "/search")).status).toBe(400);
    expect((await api(cookie, "GET", "/search?q=%20")).status).toBe(400);
    expect((await api(cookie, "GET", `/search?q=${"a".repeat(41)}`)).status).toBe(400);
    expect((await api(cookie, "GET", "/search?q=a&after=junk")).status).toBe(400);
  });
});
