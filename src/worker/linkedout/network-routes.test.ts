import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { createTestDb } from "../db/test-db";
import { MAX_PENDING_OUTGOING, NETWORK_PAGE_SIZE, networkStore } from "./network-store";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };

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

async function api(who: Who | null, method: string, path: string) {
  return app.request(
    `${BASE}/api/linkedout${path}`,
    { method, headers: { ...json, ...(who ? { cookie: who.cookie } : {}) } },
    env,
  );
}

type Page = { items: { id: string; name: string }[]; nextCursor: string | null };
const page = async (who: Who, path: string) => (await api(who, "GET", path).then((r) => r.json())) as Page;
type Profile = {
  counts: { connections: number; followers: number };
  relationship: { connection: string; following: boolean } | null;
};
const profile = async (who: Who, id: string) =>
  (await api(who, "GET", `/players/${id}`).then((r) => r.json())) as Profile;

async function connect(a: Who, b: Who) {
  expect((await api(a, "POST", `/connections/${b.id}`)).status).toBe(201);
  expect((await api(b, "POST", `/connections/${a.id}/accept`)).status).toBe(200);
}

describe("network auth", () => {
  it("rejects unauthenticated requests", async () => {
    for (const [method, path] of [
      ["GET", "/connections"],
      ["GET", "/requests/incoming"],
      ["GET", "/requests/outgoing"],
      ["POST", "/connections/x"],
      ["POST", "/follows/x"],
    ] as const) {
      expect((await api(null, method, path)).status, `${method} ${path}`).toBe(401);
    }
  });
});

describe("connection requests", () => {
  it("sends, lists on both sides, and accepts", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    expect((await api(asha, "POST", `/connections/${ravi.id}`)).status).toBe(201);

    expect((await page(asha, "/requests/outgoing")).items.map((i) => i.name)).toEqual(["Ravi"]);
    expect((await page(ravi, "/requests/incoming")).items.map((i) => i.name)).toEqual(["Asha"]);
    expect((await profile(asha, ravi.id)).relationship?.connection).toBe("pending_out");
    expect((await profile(ravi, asha.id)).relationship?.connection).toBe("pending_in");

    expect((await api(ravi, "POST", `/connections/${asha.id}/accept`)).status).toBe(200);
    expect((await page(asha, "/connections")).items.map((i) => i.name)).toEqual(["Ravi"]);
    expect((await page(ravi, "/connections")).items.map((i) => i.name)).toEqual(["Asha"]);
    expect((await page(ravi, "/requests/incoming")).items).toEqual([]);
    expect((await profile(asha, ravi.id)).relationship?.connection).toBe("connected");
    expect((await profile(asha, ravi.id)).counts.connections).toBe(1);
    expect((await profile(ravi, ravi.id)).counts.connections).toBe(1);
  });

  it("refuses to connect with yourself or an unknown Player", async () => {
    const asha = await signIn("Asha");
    expect((await api(asha, "POST", `/connections/${asha.id}`)).status).toBe(400);
    expect((await api(asha, "POST", "/connections/nobody")).status).toBe(404);
  });

  it("refuses duplicates in either direction", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await api(asha, "POST", `/connections/${ravi.id}`);
    const again = await api(asha, "POST", `/connections/${ravi.id}`);
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: "already_requested" });
    const reverse = await api(ravi, "POST", `/connections/${asha.id}`);
    expect(reverse.status).toBe(409);
    expect(await reverse.json()).toEqual({ error: "request_from_them" });

    await api(ravi, "POST", `/connections/${asha.id}/accept`);
    for (const who of [asha, ravi]) {
      const other = who === asha ? ravi : asha;
      const res = await api(who, "POST", `/connections/${other.id}`);
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: "already_connected" });
    }
  });

  it("lets only the addressee accept or decline", async () => {
    const [asha, ravi, mia] = [await signIn("Asha"), await signIn("Ravi"), await signIn("Mia")];
    await api(asha, "POST", `/connections/${ravi.id}`);
    expect((await api(asha, "POST", `/connections/${ravi.id}/accept`)).status).toBe(404);
    expect((await api(asha, "POST", `/connections/${ravi.id}/decline`)).status).toBe(404);
    expect((await api(mia, "POST", `/connections/${asha.id}/accept`)).status).toBe(404);
    expect((await profile(asha, ravi.id)).relationship?.connection).toBe("pending_out");
  });

  it("declines, and the pair can start over", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await api(asha, "POST", `/connections/${ravi.id}`);
    expect((await api(ravi, "POST", `/connections/${asha.id}/decline`)).status).toBe(200);
    expect((await profile(asha, ravi.id)).relationship?.connection).toBe("none");
    expect((await api(ravi, "POST", `/connections/${asha.id}`)).status).toBe(201);
  });

  it("withdraws only your own pending request", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await api(asha, "POST", `/connections/${ravi.id}`);
    expect((await api(ravi, "DELETE", `/connections/${asha.id}/request`)).status).toBe(404);
    expect((await api(asha, "DELETE", `/connections/${ravi.id}/request`)).status).toBe(200);
    expect((await page(ravi, "/requests/incoming")).items).toEqual([]);
    expect((await api(asha, "DELETE", `/connections/${ravi.id}/request`)).status).toBe(404);
  });

  it("removes a connection from either side, but not a pending request", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await api(asha, "POST", `/connections/${ravi.id}`);
    expect((await api(asha, "DELETE", `/connections/${ravi.id}`)).status).toBe(404);
    await api(ravi, "POST", `/connections/${asha.id}/accept`);
    expect((await api(ravi, "DELETE", `/connections/${asha.id}`)).status).toBe(200);
    expect((await page(asha, "/connections")).items).toEqual([]);
    expect((await profile(asha, ravi.id)).counts.connections).toBe(0);
  });

  it(`allows at most ${MAX_PENDING_OUTGOING} pending outgoing requests`, async () => {
    const asha = await signIn("Asha");
    const others: Who[] = [];
    for (let i = 0; i <= MAX_PENDING_OUTGOING; i++) others.push(await signIn(`P${i}`));
    for (const other of others.slice(0, MAX_PENDING_OUTGOING)) {
      expect((await api(asha, "POST", `/connections/${other.id}`)).status).toBe(201);
    }
    const last = others[MAX_PENDING_OUTGOING] as Who;
    const res = await api(asha, "POST", `/connections/${last.id}`);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "too_many_pending" });
    // Answering a request frees a slot.
    await api(others[0] as Who, "POST", `/connections/${asha.id}/decline`);
    expect((await api(asha, "POST", `/connections/${last.id}`)).status).toBe(201);
  });

  it(`keeps the ${MAX_PENDING_OUTGOING} cap in the insert itself, so simultaneous requests cannot pass it`, async () => {
    const asha = await signIn("Asha");
    const others: Who[] = [];
    for (let i = 0; i < MAX_PENDING_OUTGOING + 2; i++) others.push(await signIn(`P${i}`));
    const store = networkStore(db);
    // No count asked first, as when racing requests all counted too few: the insert alone stops at the cap.
    const sent = [];
    for (const other of others) sent.push(await store.request(asha.id, other.id, new Date(clock)));
    expect(sent.filter(Boolean)).toHaveLength(MAX_PENDING_OUTGOING);
    expect(sent.slice(MAX_PENDING_OUTGOING)).toEqual([false, false]);
  });
});

describe("pagination", () => {
  it("pages connections from both sides, newest first, without gaps", async () => {
    const me = await signIn("Me");
    const total = NETWORK_PAGE_SIZE + 5;
    const names: string[] = [];
    for (let i = 0; i < total; i++) {
      const other = await signIn(`Friend${i}`);
      // Half the requests come from the other side.
      if (i % 2 === 0) await connect(me, other);
      else await connect(other, me);
      names.push(`Friend${i}`);
    }
    const first = await page(me, "/connections");
    expect(first.items).toHaveLength(NETWORK_PAGE_SIZE);
    expect(first.nextCursor).not.toBeNull();
    const second = await page(me, `/connections?after=${encodeURIComponent(first.nextCursor as string)}`);
    expect(second.items).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    expect([...first.items, ...second.items].map((i) => i.name)).toEqual(names.reverse());
  });

  it("pages incoming requests and rejects a bad cursor", async () => {
    const me = await signIn("Me");
    for (let i = 0; i < NETWORK_PAGE_SIZE + 1; i++) {
      const other = await signIn(`Asker${i}`);
      await api(other, "POST", `/connections/${me.id}`);
    }
    const first = await page(me, "/requests/incoming");
    expect(first.items).toHaveLength(NETWORK_PAGE_SIZE);
    const second = await page(me, `/requests/incoming?after=${encodeURIComponent(first.nextCursor as string)}`);
    expect(second.items.map((i) => i.name)).toEqual(["Asker0"]);
    expect(second.nextCursor).toBeNull();
    expect((await api(me, "GET", "/connections?after=junk")).status).toBe(400);
  });
});

describe("follows", () => {
  it("follows and unfollows without connecting, and counts followers", async () => {
    const [asha, ravi, mia] = [await signIn("Asha"), await signIn("Ravi"), await signIn("Mia")];
    expect((await api(asha, "POST", `/follows/${ravi.id}`)).status).toBe(200);
    expect((await api(asha, "POST", `/follows/${ravi.id}`)).status).toBe(200);
    await api(mia, "POST", `/follows/${ravi.id}`);

    const seen = await profile(asha, ravi.id);
    expect(seen.relationship).toEqual({ connection: "none", following: true });
    expect(seen.counts).toEqual({ connections: 0, followers: 2 });
    expect((await profile(ravi, asha.id)).relationship?.following).toBe(false);

    await api(asha, "DELETE", `/follows/${ravi.id}`);
    expect((await profile(asha, ravi.id)).counts.followers).toBe(1);
  });

  it("does not follow automatically when a request is accepted", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await connect(asha, ravi);
    expect((await profile(asha, ravi.id)).relationship?.following).toBe(false);
    expect((await profile(asha, ravi.id)).counts.followers).toBe(0);
  });

  it("refuses to follow yourself or an unknown Player", async () => {
    const asha = await signIn("Asha");
    expect((await api(asha, "POST", `/follows/${asha.id}`)).status).toBe(400);
    expect((await api(asha, "POST", "/follows/nobody")).status).toBe(404);
  });

  it("has no relationship on your own profile", async () => {
    const asha = await signIn("Asha");
    expect((await profile(asha, asha.id)).relationship).toBeNull();
  });
});
