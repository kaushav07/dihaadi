import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { lives, profileViews } from "../db/schema";
import { createTestDb } from "../db/test-db";
import { VIEWERS_PAGE_SIZE, VIEWERS_WINDOW_DAYS } from "./ritual-store";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const DAY = 86_400_000;

let db: Db;
let app: ReturnType<typeof createApp>;
let clock: number;
const env = { DEV_LOGIN: "1" } as unknown as Env;

beforeEach(() => {
  db = createTestDb();
  clock = Date.UTC(2026, 0, 10, 12);
  let ids = 0;
  app = createApp({
    presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
    identify: async () => null,
    db: () => db,
    oauth: () => null,
    now: () => clock,
    newId: () => `id${++ids}`,
  });
});

type Who = { cookie: string; id: string };

async function api(who: Who | null, method: string, path: string, body?: unknown) {
  return app.request(
    `${BASE}/api/linkedout${path}`,
    {
      method,
      headers: { ...json, ...(who ? { cookie: who.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
}

async function signIn(name: string): Promise<Who> {
  const res = await app.request(
    `${BASE}/api/auth/dev-login`,
    { method: "POST", headers: json, body: JSON.stringify({ name }) },
    env,
  );
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  const me = (await api({ cookie, id: "" }, "GET", "/me").then((r) => r.json())) as { id: string };
  return { cookie, id: me.id };
}

async function connect(a: Who, b: Who) {
  expect((await api(a, "POST", `/connections/${b.id}`)).status).toBe(201);
  expect((await api(b, "POST", `/connections/${a.id}/accept`)).status).toBe(200);
}

/** Gives a Player a Life with these Skill levels. */
async function giveSkills(who: Who, skills: Record<string, number>) {
  await db.insert(lives).values({
    playerId: who.id,
    degreeId: "btech",
    collegeTierId: "tier-1",
    cityId: "delhi",
    areaId: "x",
    homeKind: "single-room",
    bankBalance: 0,
    skills,
    createdAt: new Date(clock),
  });
}

type SkillView = { id: string; endorsements: number; endorsedByMe: boolean };
type Profile = { openToWork: boolean; skills: SkillView[] };
const profile = async (viewer: Who, id: string) =>
  (await api(viewer, "GET", `/players/${id}`).then((r) => r.json())) as Profile;
const endorse = (who: Who, target: Who, skill: string) =>
  api(who, "PUT", `/players/${target.id}/skills/${skill}/endorsement`);
const unendorse = (who: Who, target: Who, skill: string) =>
  api(who, "DELETE", `/players/${target.id}/skills/${skill}/endorsement`);

type Viewers = { items: { id: string; name: string; viewedAt: number }[]; nextCursor: string | null };
const viewers = async (who: Who, after?: string) =>
  (await api(who, "GET", `/me/viewers${after ? `?after=${encodeURIComponent(after)}` : ""}`).then((r) =>
    r.json(),
  )) as Viewers;

describe("ritual auth", () => {
  it("rejects unauthenticated requests", async () => {
    for (const [method, path] of [
      ["PUT", "/players/x/skills/dsa/endorsement"],
      ["DELETE", "/players/x/skills/dsa/endorsement"],
      ["PUT", "/me/open-to-work"],
      ["GET", "/me/viewers"],
    ] as const) {
      expect((await api(null, method, path)).status, `${method} ${path}`).toBe(401);
    }
  });
});

describe("endorsements", () => {
  it("lets a Connection endorse a Skill, counts it, and un-endorses", async () => {
    const [asha, ravi, meera] = [await signIn("Asha"), await signIn("Ravi"), await signIn("Meera")];
    await giveSkills(asha, { dsa: 5, communication: 3 });
    await connect(ravi, asha);
    await connect(meera, asha);

    expect((await endorse(ravi, asha, "dsa")).status).toBe(200);
    expect((await endorse(meera, asha, "dsa")).status).toBe(200);

    const seenByRavi = await profile(ravi, asha.id);
    expect(seenByRavi.skills.find((s) => s.id === "dsa")).toMatchObject({ endorsements: 2, endorsedByMe: true });
    expect(seenByRavi.skills.find((s) => s.id === "communication")).toMatchObject({
      endorsements: 0,
      endorsedByMe: false,
    });
    // The endorsed Player sees the counts on their own profile.
    const own = await profile(asha, asha.id);
    expect(own.skills.find((s) => s.id === "dsa")).toMatchObject({ endorsements: 2, endorsedByMe: false });

    expect((await unendorse(ravi, asha, "dsa")).status).toBe(200);
    expect((await profile(ravi, asha.id)).skills.find((s) => s.id === "dsa")).toMatchObject({
      endorsements: 1,
      endorsedByMe: false,
    });
  });

  it("keeps one endorsement per endorser, Player and Skill", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await giveSkills(asha, { dsa: 5 });
    await connect(ravi, asha);
    expect((await endorse(ravi, asha, "dsa")).status).toBe(200);
    expect((await endorse(ravi, asha, "dsa")).status).toBe(200);
    expect((await profile(ravi, asha.id)).skills[0]?.endorsements).toBe(1);
  });

  it("refuses non-Connections, yourself, unknown Players and Skills the Player lacks", async () => {
    const [asha, ravi, stranger] = [await signIn("Asha"), await signIn("Ravi"), await signIn("Stranger")];
    await giveSkills(asha, { dsa: 5 });
    await connect(ravi, asha);

    const notConnected = await endorse(stranger, asha, "dsa");
    expect(notConnected.status).toBe(403);
    expect(await notConnected.json()).toEqual({ error: "not_connected" });
    // A pending request is not a Connection.
    await api(stranger, "POST", `/connections/${asha.id}`);
    expect((await endorse(stranger, asha, "dsa")).status).toBe(403);

    expect((await endorse(asha, asha, "dsa")).status).toBe(400);
    expect((await api(ravi, "PUT", "/players/nobody/skills/dsa/endorsement")).status).toBe(404);
    const lacks = await endorse(ravi, asha, "communication");
    expect(lacks.status).toBe(404);
    expect(await lacks.json()).toEqual({ error: "no_such_skill" });
    expect((await endorse(ravi, asha, "not-a-skill")).status).toBe(404);
    expect((await profile(asha, asha.id)).skills[0]?.endorsements).toBe(0);
  });

  it("keeps an endorsement after the Connection ends and lets the endorser still withdraw it", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await giveSkills(asha, { dsa: 5 });
    await connect(ravi, asha);
    await endorse(ravi, asha, "dsa");
    await api(ravi, "DELETE", `/connections/${asha.id}`);
    expect((await profile(asha, asha.id)).skills[0]?.endorsements).toBe(1);
    expect((await unendorse(ravi, asha, "dsa")).status).toBe(200);
    expect((await profile(asha, asha.id)).skills[0]?.endorsements).toBe(0);
  });
});

describe("Open to Work", () => {
  it("is off by default, and a Player can switch it on and off", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    expect((await profile(asha, asha.id)).openToWork).toBe(false);

    const on = await api(asha, "PUT", "/me/open-to-work", { openToWork: true });
    expect(on.status).toBe(200);
    expect(await on.json()).toEqual({ openToWork: true });
    // Setting it again changes nothing.
    expect((await api(asha, "PUT", "/me/open-to-work", { openToWork: true })).status).toBe(200);

    // Public: anyone signed in sees it on the profile.
    expect((await profile(asha, asha.id)).openToWork).toBe(true);
    expect((await profile(ravi, asha.id)).openToWork).toBe(true);

    await api(asha, "PUT", "/me/open-to-work", { openToWork: false });
    expect((await profile(ravi, asha.id)).openToWork).toBe(false);
  });

  it("shows on search results", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ashok")];
    await api(asha, "PUT", "/me/open-to-work", { openToWork: true });
    const res = await api(ravi, "GET", "/search?q=as");
    const body = (await res.json()) as { players: { name: string; openToWork: boolean }[] };
    expect(body.players.map((p) => [p.name, p.openToWork])).toEqual([
      ["Asha", true],
      ["Ashok", false],
    ]);
  });

  it("refuses anything but a boolean", async () => {
    const asha = await signIn("Asha");
    for (const body of [{}, { openToWork: "yes" }, { openToWork: true, extra: 1 }, null]) {
      expect((await api(asha, "PUT", "/me/open-to-work", body)).status).toBe(400);
    }
  });
});

describe("Who viewed your profile", () => {
  it("lists a signed-in viewer, and does not record self-views", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await api(asha, "GET", `/players/${asha.id}`);
    await api(asha, "GET", "/me");
    expect((await viewers(asha)).items).toEqual([]);

    await api(ravi, "GET", `/players/${asha.id}`);
    const seen = await viewers(asha);
    expect(seen.items).toEqual([{ id: ravi.id, name: "Ravi", avatarUrl: null, viewedAt: clock }]);
    expect(seen.nextCursor).toBeNull();
    // Views are private to the viewed Player.
    expect((await viewers(ravi)).items).toEqual([]);
  });

  it("writes at most one row per viewer and viewed Player per UTC day", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await api(ravi, "GET", `/players/${asha.id}`);
    clock += 60_000;
    await api(ravi, "GET", `/players/${asha.id}`);
    await api(ravi, "GET", `/players/${asha.id}`);
    expect(await db.select().from(profileViews)).toHaveLength(1);
    // The first view of the day is the one kept.
    expect((await viewers(asha)).items[0]?.viewedAt).toBe(Date.UTC(2026, 0, 10, 12));

    clock = Date.UTC(2026, 0, 11, 0, 0, 1);
    await api(ravi, "GET", `/players/${asha.id}`);
    expect(await db.select().from(profileViews)).toHaveLength(2);
  });

  it("only lists the last 30 days", async () => {
    const [asha, ravi, meera] = [await signIn("Asha"), await signIn("Ravi"), await signIn("Meera")];
    await api(ravi, "GET", `/players/${asha.id}`);
    clock += (VIEWERS_WINDOW_DAYS - 1) * DAY;
    await api(meera, "GET", `/players/${asha.id}`);
    expect((await viewers(asha)).items.map((v) => v.name)).toEqual(["Meera", "Ravi"]);

    clock += 2 * DAY;
    expect((await viewers(asha)).items.map((v) => v.name)).toEqual(["Meera"]);
  });

  it("pages newest first", async () => {
    const asha = await signIn("Asha");
    const total = VIEWERS_PAGE_SIZE + 3;
    for (let i = 0; i < total; i++) {
      const who = await signIn(`V${String(i).padStart(2, "0")}`);
      clock += 1000;
      await api(who, "GET", `/players/${asha.id}`);
    }
    const first = await viewers(asha);
    expect(first.items).toHaveLength(VIEWERS_PAGE_SIZE);
    expect(first.items[0]?.name).toBe(`V${String(total - 1).padStart(2, "0")}`);
    expect(first.nextCursor).not.toBeNull();
    const second = await viewers(asha, first.nextCursor ?? "");
    expect(second.items).toHaveLength(3);
    expect(second.nextCursor).toBeNull();
    const names = [...first.items, ...second.items].map((v) => v.name);
    expect(new Set(names).size).toBe(total);
    expect((await api(asha, "GET", "/me/viewers?after=garbage")).status).toBe(400);
  });

  it("does not record a view of a Player who does not exist", async () => {
    const ravi = await signIn("Ravi");
    expect((await api(ravi, "GET", "/players/nobody")).status).toBe(404);
    expect(await db.select().from(profileViews)).toHaveLength(0);
  });
});
