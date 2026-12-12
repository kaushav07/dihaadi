import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { posts } from "../db/schema";
import { createTestDb } from "../db/test-db";
import { FEED_WINDOW_MS, MAX_POSTS_PER_DAY, POST_PAGE_SIZE } from "./post-store";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const DAY = 86_400_000;

let db: Db;
let app: ReturnType<typeof createApp>;
let clock: number;
const env = { DEV_LOGIN: "1" } as unknown as Env;

beforeEach(() => {
  db = createTestDb();
  clock = Date.UTC(2026, 0, 1);
  let ids = 0;
  app = createApp({
    presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
    identify: async () => null,
    db: () => db,
    oauth: () => null,
    now: () => clock++,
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
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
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

type Post = {
  id: string;
  text: string;
  author: { id: string; name: string };
  own: boolean;
  createdAt: number;
  reactions: { counts: Record<string, number>; mine: string | null };
};
type Page = { items: Post[]; nextCursor: string | null };

const OPINION = { templateId: "unpopular-opinion", values: { "hot-take": "wfo" } };
const post = (who: Who, body: unknown = OPINION) => api(who, "POST", "/posts", body);
const made = async (who: Who) => (await post(who).then((r) => r.json())) as Post;
const feed = async (who: Who, after?: string) =>
  (await api(who, "GET", `/feed${after ? `?after=${encodeURIComponent(after)}` : ""}`).then((r) => r.json())) as Page;

async function connect(a: Who, b: Who) {
  expect((await api(a, "POST", `/connections/${b.id}`)).status).toBe(201);
  expect((await api(b, "POST", `/connections/${a.id}/accept`)).status).toBe(200);
}

describe("posts auth", () => {
  it("rejects unauthenticated requests", async () => {
    for (const [method, path] of [
      ["POST", "/posts"],
      ["DELETE", "/posts/x"],
      ["PUT", "/posts/x/reaction"],
      ["DELETE", "/posts/x/reaction"],
      ["GET", "/feed"],
      ["GET", "/players/x/posts"],
    ] as const) {
      expect((await api(null, method, path)).status, `${method} ${path}`).toBe(401);
    }
  });
});

describe("creating posts", () => {
  it("renders a template with the chosen options", async () => {
    const asha = await signIn("Asha");
    const res = await post(asha);
    expect(res.status).toBe(201);
    const body = (await res.json()) as Post;
    expect(body.text).toBe("Unpopular opinion: Work from office builds culture (and traffic). Thoughts?");
    expect(body.author.id).toBe(asha.id);
    expect(body.own).toBe(true);
    expect(body.reactions).toEqual({ counts: {}, mine: null });
  });

  it("accepts no free text", async () => {
    const asha = await signIn("Asha");
    const bad: unknown[] = [
      { text: "Hello world" },
      { ...OPINION, text: "Hello world" },
      { templateId: "unpopular-opinion", values: { "hot-take": "Hello world" } },
      { templateId: "unpopular-opinion", values: {} },
      { templateId: "made-up", values: {} },
      { templateId: "unpopular-opinion", values: { "hot-take": 1 } },
      null,
    ];
    for (const body of bad) expect((await post(asha, body)).status, JSON.stringify(body)).toBe(400);
    expect(((await api(asha, "GET", `/players/${asha.id}/posts`).then((r) => r.json())) as Page).items).toEqual([]);
  });

  it("drops values for slots the template does not use", async () => {
    const asha = await signIn("Asha");
    const res = await post(asha, { templateId: "unpopular-opinion", values: { "hot-take": "wfo", role: "nonsense" } });
    expect(res.status).toBe(201);
  });

  it(`limits a Player to ${MAX_POSTS_PER_DAY} posts in 24 hours`, async () => {
    const asha = await signIn("Asha");
    const bhavna = await signIn("Bhavna");
    for (let i = 0; i < MAX_POSTS_PER_DAY; i++) expect((await post(asha)).status).toBe(201);
    const blocked = await post(asha);
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toEqual({ error: "daily_post_limit" });
    // The limit is per Player.
    expect((await post(bhavna)).status).toBe(201);
    // And it rolls: a day later Asha can post again.
    clock += DAY + 1000;
    expect((await post(asha)).status).toBe(201);
  });

  it("holds the daily limit when other posts land between the check and the write", async () => {
    const asha = await signIn("Asha");
    // Simultaneous requests: the limit's worth of Asha's posts arrive just as this one is written.
    const real = db;
    let landed = false;
    db = new Proxy(real, {
      get(target, prop, receiver) {
        if (prop !== "insert") return Reflect.get(target, prop, receiver);
        return (table: typeof posts) => {
          if (table === posts && !landed) {
            landed = true;
            void real
              .insert(posts)
              .values(
                Array.from({ length: MAX_POSTS_PER_DAY }, (_, i) => ({
                  id: `rival${i}`,
                  authorId: asha.id,
                  templateId: "unpopular-opinion",
                  slotValues: { "hot-take": "wfo" },
                  createdAt: new Date(clock),
                })),
              )
              .then(() => undefined);
          }
          return target.insert(table);
        };
      },
    });
    const res = await post(asha);
    db = real;
    expect(landed).toBe(true);
    expect(res.status).toBe(429);
    expect(await db.select().from(posts).where(eq(posts.authorId, asha.id))).toHaveLength(MAX_POSTS_PER_DAY);
  });
});

describe("deleting posts", () => {
  it("lets only the author delete, and takes the reactions with it", async () => {
    const asha = await signIn("Asha");
    const bhavna = await signIn("Bhavna");
    const p = await made(asha);
    await api(bhavna, "PUT", `/posts/${p.id}/reaction`, { kind: "funny" });

    expect((await api(bhavna, "DELETE", `/posts/${p.id}`)).status).toBe(404);
    expect((await api(asha, "DELETE", `/posts/${p.id}`)).status).toBe(200);
    expect((await api(asha, "DELETE", `/posts/${p.id}`)).status).toBe(404);
    expect(((await api(asha, "GET", `/players/${asha.id}/posts`).then((r) => r.json())) as Page).items).toEqual([]);
    expect((await api(bhavna, "PUT", `/posts/${p.id}/reaction`, { kind: "funny" })).status).toBe(404);
  });
});

describe("reactions", () => {
  it("keeps one reaction per Player per post, changeable and removable", async () => {
    const asha = await signIn("Asha");
    const bhavna = await signIn("Bhavna");
    const p = await made(asha);
    const react = async (who: Who, kind: string) =>
      (await api(who, "PUT", `/posts/${p.id}/reaction`, { kind }).then((r) => r.json())) as Post["reactions"];

    expect(await react(bhavna, "celebrate")).toEqual({ counts: { celebrate: 1 }, mine: "celebrate" });
    expect(await react(bhavna, "celebrate")).toEqual({ counts: { celebrate: 1 }, mine: "celebrate" });
    // Changing replaces; it never adds a second reaction.
    expect(await react(bhavna, "chai-pe-charcha")).toEqual({
      counts: { "chai-pe-charcha": 1 },
      mine: "chai-pe-charcha",
    });
    expect(await react(asha, "funny")).toEqual({ counts: { "chai-pe-charcha": 1, funny: 1 }, mine: "funny" });

    const seen = (await feed(asha)).items[0];
    expect(seen?.reactions).toEqual({ counts: { "chai-pe-charcha": 1, funny: 1 }, mine: "funny" });

    const removed = await api(bhavna, "DELETE", `/posts/${p.id}/reaction`);
    expect(await removed.json()).toEqual({ counts: { funny: 1 }, mine: null });
    expect((await api(bhavna, "DELETE", `/posts/${p.id}/reaction`)).status).toBe(200);
  });

  it("refuses unknown reactions and unknown posts", async () => {
    const asha = await signIn("Asha");
    const p = await made(asha);
    expect((await api(asha, "PUT", `/posts/${p.id}/reaction`, { kind: "angry" })).status).toBe(400);
    expect((await api(asha, "PUT", `/posts/${p.id}/reaction`, { kind: "funny", text: "hi" })).status).toBe(400);
    expect((await api(asha, "PUT", "/posts/nope/reaction", { kind: "funny" })).status).toBe(404);
  });
});

describe("the feed", () => {
  it("shows your posts, Connections' and Follows', never strangers' or pending requests'", async () => {
    const me = await signIn("Me");
    const friend = await signIn("Friend");
    const idol = await signIn("Idol");
    const stranger = await signIn("Stranger");
    const pending = await signIn("Pending");
    await connect(me, friend);
    await api(me, "POST", `/follows/${idol.id}`);
    await api(pending, "POST", `/connections/${me.id}`);

    const mine = await made(me);
    const theirs = await made(friend);
    const followed = await made(idol);
    await made(stranger);
    await made(pending);

    const ids = (await feed(me)).items.map((p) => p.id);
    // Newest first.
    expect(ids).toEqual([followed.id, theirs.id, mine.id]);

    // A connection is mutual for the feed; a follow is one way.
    expect((await feed(friend)).items.map((p) => p.id)).toEqual([theirs.id, mine.id]);
    expect((await feed(idol)).items.map((p) => p.id)).toEqual([followed.id]);
    expect((await feed(stranger)).items.map((p) => p.id)).toHaveLength(1);
  });

  it("stops showing someone after unfollow or removing the connection", async () => {
    const me = await signIn("Me");
    const friend = await signIn("Friend");
    const idol = await signIn("Idol");
    await connect(me, friend);
    await api(me, "POST", `/follows/${idol.id}`);
    await made(friend);
    await made(idol);
    expect((await feed(me)).items).toHaveLength(2);
    await api(me, "DELETE", `/follows/${idol.id}`);
    await api(friend, "DELETE", `/connections/${me.id}`);
    expect((await feed(me)).items).toHaveLength(0);
  });

  it("pages 20 at a time without repeats or gaps", async () => {
    const me = await signIn("Me");
    const friend = await signIn("Friend");
    const idol = await signIn("Idol");
    await connect(me, friend);
    await api(me, "POST", `/follows/${idol.id}`);
    // 10 + 10 + 3 posts stay inside the daily limit per author.
    const all: string[] = [];
    for (const [who, n] of [
      [me, 10],
      [friend, 10],
      [idol, 3],
    ] as const) {
      for (let i = 0; i < n; i++) all.unshift((await made(who)).id);
    }
    expect(all).toHaveLength(23);

    const first = await feed(me);
    expect(first.items).toHaveLength(POST_PAGE_SIZE);
    expect(first.nextCursor).not.toBeNull();
    const second = await feed(me, first.nextCursor as string);
    expect(second.items).toHaveLength(3);
    expect(second.nextCursor).toBeNull();
    expect([...first.items, ...second.items].map((p) => p.id)).toEqual(all);
  });

  it("pages stably when posts share a timestamp", async () => {
    const me = await signIn("Me");
    const frozen = clock;
    const ids: string[] = [];
    for (let i = 0; i < 8; i++) {
      clock = frozen;
      ids.push((await made(me)).id);
    }
    const rows = (await feed(me)).items;
    expect(new Set(rows.map((p) => p.createdAt)).size).toBe(1);
    expect(rows.map((p) => p.id)).toEqual([...ids].sort().reverse());
  });

  it("only looks back a week", async () => {
    const me = await signIn("Me");
    await made(me);
    clock += FEED_WINDOW_MS + 1000;
    const fresh = await made(me);
    expect((await feed(me)).items.map((p) => p.id)).toEqual([fresh.id]);
    // The profile still shows everything.
    expect(((await api(me, "GET", `/players/${me.id}/posts`).then((r) => r.json())) as Page).items).toHaveLength(2);
  });

  it("rejects a bad cursor", async () => {
    const me = await signIn("Me");
    for (const after of ["nope", "[1]", '["a","b"]']) {
      expect((await api(me, "GET", `/feed?after=${encodeURIComponent(after)}`)).status, after).toBe(400);
    }
  });
});

describe("posts on a profile", () => {
  it("shows a Player's posts to any signed-in Player, newest first, with the viewer's reaction", async () => {
    const asha = await signIn("Asha");
    const stranger = await signIn("Stranger");
    const first = await made(asha);
    const second = await made(asha);
    await api(stranger, "PUT", `/posts/${first.id}/reaction`, { kind: "insightful" });

    const page = (await api(stranger, "GET", `/players/${asha.id}/posts`).then((r) => r.json())) as Page;
    expect(page.items.map((p) => p.id)).toEqual([second.id, first.id]);
    expect(page.items[1]?.reactions).toEqual({ counts: { insightful: 1 }, mine: "insightful" });
    expect(page.items[0]?.reactions.mine).toBeNull();
  });
});
