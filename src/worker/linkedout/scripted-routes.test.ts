import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { reactions } from "../../shared/linkedout";
import { scriptedCharacters } from "../../shared/scripted-characters";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { posts } from "../db/schema";
import { createTestDb } from "../db/test-db";
import { POST_PAGE_SIZE } from "./post-store";
import { scriptedSeedStatements } from "./scripted-seed";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
const START = Date.UTC(2027, 2, 10, 12);

let db: Db;
let app: ReturnType<typeof createApp>;
let clock: number;

beforeEach(async () => {
  db = createTestDb();
  clock = START;
  let ids = 0;
  app = createApp({
    presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
    identify: async () => null,
    db: () => db,
    oauth: () => null,
    now: () => clock,
    newId: () => `id${++ids}`,
  });
  for (const s of scriptedSeedStatements()) await db.run(sql.raw(s));
});

type Who = { cookie: string; id: string };
type Post = { id: string; text: string; author: { id: string; name: string }; createdAt: number; scripted: boolean };
type Page = { items: Post[]; nextCursor: string | null };

async function api(who: Who, method: string, path: string, body?: unknown) {
  return app.request(
    `${BASE}/api/linkedout${path}`,
    { method, headers: { ...json, cookie: who.cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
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

const feed = async (who: Who, after?: string) =>
  (await api(who, "GET", `/feed${after ? `?after=${encodeURIComponent(after)}` : ""}`).then((r) => r.json())) as Page;

const poster = scriptedCharacters[0];
if (!poster) throw new Error("no Scripted Characters");
const others = scriptedCharacters.slice(1, 5);

describe("suggested people", () => {
  it("lists Scripted Characters, HR first, and drops the ones you connect with", async () => {
    const asha = await signIn("Asha");
    const body = (await api(asha, "GET", "/suggestions").then((r) => r.json())) as {
      items: { id: string; name: string; headline: string; scripted: { kind: string; companyName: string } }[];
    };
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.items[0]?.scripted.kind).toBe("hr");
    expect(body.items.every((i) => scriptedCharacters.some((c) => c.playerId === i.id))).toBe(true);
    expect(body.items[0]?.headline.length).toBeGreaterThan(0);

    const first = body.items[0];
    expect((await api(asha, "POST", `/connections/${first?.id}`)).status).toBe(201);
    const after = (await api(asha, "GET", "/suggestions").then((r) => r.json())) as typeof body;
    expect(after.items.map((i) => i.id)).not.toContain(first?.id);
  });

  it("leaves out retired characters", async () => {
    await db.run(sql`update scripted_characters set retired_at = ${START} where character_id = ${poster.id}`);
    const asha = await signIn("Asha");
    const body = (await api(asha, "GET", "/suggestions").then((r) => r.json())) as { items: { id: string }[] };
    expect(body.items.map((i) => i.id)).not.toContain(poster.playerId);
  });
});

describe("connecting with a Scripted Character", () => {
  it("is accepted straight away, with no request left waiting", async () => {
    const asha = await signIn("Asha");
    const res = await api(asha, "POST", `/connections/${poster.playerId}`);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ state: "connected" });
    const connections = (await api(asha, "GET", "/connections").then((r) => r.json())) as { items: { id: string }[] };
    expect(connections.items.map((i) => i.id)).toEqual([poster.playerId]);
    const out = (await api(asha, "GET", "/requests/outgoing").then((r) => r.json())) as { items: unknown[] };
    expect(out.items).toEqual([]);
    expect((await api(asha, "POST", `/connections/${poster.playerId}`)).status).toBe(409);
  });

  it("does not auto-accept real Players", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    expect(await api(asha, "POST", `/connections/${ravi.id}`).then((r) => r.json())).toEqual({ state: "pending_out" });
  });
});

describe("Scripted Characters' Posts in feeds", () => {
  it("shows posts from a connection, marked scripted, newest first", async () => {
    const asha = await signIn("Asha");
    expect((await feed(asha)).items).toEqual([]);
    for (const c of [poster, ...others]) await api(asha, "POST", `/connections/${c.playerId}`);
    const page = await feed(asha);
    expect(page.items.length).toBe(POST_PAGE_SIZE);
    expect(page.items.every((p) => p.scripted)).toBe(true);
    expect(page.items.every((p) => p.createdAt <= START)).toBe(true);
    const times = page.items.map((p) => p.createdAt);
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(page.items[0]?.text.length).toBeGreaterThan(0);
  });

  it("also shows them to a Player who only follows", async () => {
    const asha = await signIn("Asha");
    await api(asha, "POST", `/follows/${poster.playerId}`);
    const page = await feed(asha);
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((p) => p.author.id === poster.playerId)).toBe(true);
  });

  it("merges with real posts in order and pages without gaps or repeats", async () => {
    const asha = await signIn("Asha");
    for (const c of [poster, ...others]) await api(asha, "POST", `/connections/${c.playerId}`);
    // Real posts spread over the last day, between the scripted ones.
    for (let i = 0; i < 5; i++) {
      clock = START - (i + 1) * 3_000_000;
      expect(
        (await api(asha, "POST", "/posts", { templateId: "unpopular-opinion", values: { "hot-take": "wfo" } })).status,
      ).toBe(201);
    }
    clock = START;

    const seen: Post[] = [];
    let cursor: string | null | undefined;
    for (let guard = 0; guard < 40; guard++) {
      const page: Page = await feed(asha, cursor ?? undefined);
      seen.push(...page.items);
      cursor = page.nextCursor;
      if (!cursor) break;
    }
    expect(seen.length).toBeGreaterThan(POST_PAGE_SIZE * 2);
    expect(new Set(seen.map((p) => p.id)).size).toBe(seen.length);
    const times = seen.map((p) => p.createdAt);
    expect(times).toEqual([...times].sort((a, b) => b - a));
    const real = seen.filter((p) => !p.scripted);
    expect(real).toHaveLength(5);
    // The real posts really are interleaved, not all at one end.
    const first = seen.findIndex((p) => !p.scripted);
    const last = seen.findLastIndex((p) => !p.scripted);
    expect(last - first).toBeGreaterThan(5);
  });

  it("shows the same Posts to everyone and the same Posts on a re-read", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    for (const who of [asha, ravi]) await api(who, "POST", `/connections/${poster.playerId}`);
    const a = await feed(asha);
    expect(await feed(asha)).toEqual(a);
    expect((await feed(ravi)).items.map((p) => p.id)).toEqual(a.items.map((p) => p.id));
  });

  it("does not write them to D1", async () => {
    const asha = await signIn("Asha");
    await api(asha, "POST", `/connections/${poster.playerId}`);
    expect((await feed(asha)).items.length).toBeGreaterThan(0);
    expect(await db.select().from(posts)).toEqual([]);
  });

  it("shows nothing from a Player who is not in your network, and nothing after retirement", async () => {
    const asha = await signIn("Asha");
    expect((await feed(asha)).items).toEqual([]);
    await api(asha, "POST", `/connections/${poster.playerId}`);
    const before = (await feed(asha)).items.length;
    expect(before).toBeGreaterThan(0);
    await db.run(sql`update scripted_characters set retired_at = ${START - 1000} where character_id = ${poster.id}`);
    const after = (await feed(asha)).items;
    expect(after.every((p) => p.createdAt < START - 1000)).toBe(true);
    expect(after.length).toBeLessThanOrEqual(before);
  });

  it("appears on the character's profile, with the Scripted marker", async () => {
    const asha = await signIn("Asha");
    const profile = (await api(asha, "GET", `/players/${poster.playerId}`).then((r) => r.json())) as {
      scripted: { companyId: string; kind: string } | null;
    };
    expect(profile.scripted).toMatchObject({ companyId: poster.companyId, kind: poster.kind });
    const posts = (await api(asha, "GET", `/players/${poster.playerId}/posts`).then((r) => r.json())) as Page;
    expect(posts.items.length).toBeGreaterThan(0);
    expect(posts.items.every((p) => p.scripted && p.author.id === poster.playerId)).toBe(true);

    const me = (await api(asha, "GET", "/me").then((r) => r.json())) as { scripted: unknown };
    expect(me.scripted).toBeNull();
  });

  it("cannot be reacted to", async () => {
    const asha = await signIn("Asha");
    await api(asha, "POST", `/connections/${poster.playerId}`);
    const id = (await feed(asha)).items[0]?.id;
    expect((await api(asha, "PUT", `/posts/${id}/reaction`, { kind: reactions[0]?.id })).status).toBe(404);
  });
});
