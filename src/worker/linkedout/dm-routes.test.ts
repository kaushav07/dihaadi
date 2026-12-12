import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { dmSlots, dmTemplateSlots, dmTemplates, renderDm } from "../../shared/linkedout";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { conversations, messages } from "../db/schema";
import { createTestDb } from "../db/test-db";
import { DM_PAGE_SIZE, MAX_MESSAGES_PER_DAY } from "./dm-store";
import { pairKey } from "./network-store";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const DAY = 86_400_000;

let db: Db;
let app: ReturnType<typeof createApp>;
let clock: number;
const env = { DEV_LOGIN: "1" } as unknown as Env;

beforeEach(() => {
  db = createTestDb();
  clock = Date.UTC(2026, 0, 1, 10);
  let ids = 0;
  app = createApp({
    presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
    identify: async () => null,
    db: () => db,
    oauth: () => null,
    now: () => clock++,
    newId: () => `id${String(++ids).padStart(4, "0")}`,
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

/** A template that needs no slot, or the first options of every slot it has. */
const template = dmTemplates[0];
if (!template) throw new Error("no DM templates");
const hello = {
  templateId: template.id,
  values: Object.fromEntries(dmTemplateSlots(template).map((s) => [s, dmSlots[s]?.[0]?.id ?? ""])),
};

const say = (from: Who, to: Who, body: unknown = hello) => api(from, "POST", `/messages/${to.id}`, body);

type Inbox = {
  items: { playerId: string; name: string; unread: boolean; lastMessage: { mine: boolean; text: string } }[];
  nextCursor: string | null;
};
const inbox = async (who: Who, after?: string) =>
  (await api(who, "GET", `/messages${after ? `?after=${encodeURIComponent(after)}` : ""}`).then((r) =>
    r.json(),
  )) as Inbox;
type Thread = { items: { id: string; mine: boolean; text: string }[]; nextCursor: string | null };
const thread = async (who: Who, other: Who, after?: string) =>
  (await api(who, "GET", `/messages/${other.id}${after ? `?after=${encodeURIComponent(after)}` : ""}`).then((r) =>
    r.json(),
  )) as Thread;
const unread = async (who: Who) =>
  ((await api(who, "GET", "/messages/unread-count").then((r) => r.json())) as { count: number }).count;

describe("direct messages: access", () => {
  it("rejects unauthenticated requests", async () => {
    for (const [method, path] of [
      ["GET", "/messages"],
      ["GET", "/messages/unread-count"],
      ["GET", "/messages/x"],
      ["POST", "/messages/x"],
      ["POST", "/messages/x/read"],
    ] as const) {
      expect((await api(null, method, path)).status, `${method} ${path}`).toBe(401);
    }
  });

  it("refuses messages between Players who are not Connections", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    const res = await say(asha, ravi);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "not_connected" });

    // A pending request is not a Connection either.
    await api(asha, "POST", `/connections/${ravi.id}`);
    expect((await say(asha, ravi)).status).toBe(403);
    expect((await say(ravi, asha)).status).toBe(403);
    expect((await inbox(ravi)).items).toEqual([]);
  });

  it("refuses unknown Players and yourself", async () => {
    const asha = await signIn("Asha");
    expect((await api(asha, "POST", "/messages/nobody", hello)).status).toBe(404);
    expect((await say(asha, asha)).status).toBe(400);
  });

  it("stops new messages after a Connection ends but keeps the history", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await connect(asha, ravi);
    expect((await say(asha, ravi)).status).toBe(201);
    expect((await api(asha, "DELETE", `/connections/${ravi.id}`)).status).toBe(200);
    expect((await say(asha, ravi)).status).toBe(403);
    expect((await thread(ravi, asha)).items).toHaveLength(1);
  });
});

describe("direct messages: no free text", () => {
  it("accepts a template and options, and renders them", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await connect(asha, ravi);
    const res = await say(asha, ravi);
    expect(res.status).toBe(201);
    const sent = (await res.json()) as { text: string; mine: boolean };
    expect(sent.text).toBe(renderDm(hello));
    expect(sent.mine).toBe(true);
    expect((await thread(ravi, asha)).items[0]).toMatchObject({ text: renderDm(hello), mine: false });
  });

  it("refuses anything that is not a known template and its options", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await connect(asha, ravi);
    const slot = dmTemplateSlots(template);
    const cases: [string, unknown, number][] = [
      ["a text field", { text: "hello there" }, 400],
      ["a text field next to a template", { ...hello, text: "hello there" }, 400],
      ["an unknown template", { templateId: "nope", values: {} }, 400],
      ["an unknown option", { ...hello, values: { ...hello.values, [slot[0] ?? "x"]: "free text here" } }, 400],
      ["a missing slot", { ...hello, values: {} }, slot.length > 0 ? 400 : 201],
      ["an extra slot", { ...hello, values: { ...hello.values, extra: "x" } }, 400],
      ["no body", null, 400],
    ];
    for (const [name, body, status] of cases) {
      expect((await say(asha, ravi, body)).status, name).toBe(status);
    }
    // Only the last, valid case may have stored anything.
    expect((await thread(ravi, asha)).items.length).toBeLessThanOrEqual(1);
  });
});

describe("direct messages: rate limit", () => {
  it("allows 30 a day per Player, then resets the next UTC day", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await connect(asha, ravi);
    for (let i = 0; i < MAX_MESSAGES_PER_DAY; i++) expect((await say(asha, ravi)).status).toBe(201);
    const res = await say(asha, ravi);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "too_many_messages" });
    // The limit is per sender: Ravi can still answer.
    expect((await say(ravi, asha)).status).toBe(201);

    clock = Math.floor(clock / DAY + 1) * DAY + 1000;
    expect((await say(asha, ravi)).status).toBe(201);
  });

  it("holds the limit when another message lands between the check and the write", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await connect(asha, ravi);
    for (let i = 1; i < MAX_MESSAGES_PER_DAY; i++) expect((await say(asha, ravi)).status).toBe(201);
    // A simultaneous send: Asha's last message of the day arrives just as this one is written.
    const real = db;
    let landed = false;
    db = new Proxy(real, {
      get(target, prop, receiver) {
        if (prop !== "insert") return Reflect.get(target, prop, receiver);
        return (table: typeof conversations) => {
          if (table === conversations && !landed) {
            landed = true;
            void real
              .insert(messages)
              .values({
                id: "rival",
                pairKey: pairKey(asha.id, ravi.id),
                senderId: asha.id,
                templateId: "hi",
                slotValues: {},
                createdAt: new Date(clock),
              })
              .then(() => undefined);
          }
          return target.insert(table);
        };
      },
    });
    const res = await say(asha, ravi);
    db = real;
    expect(landed).toBe(true);
    expect(res.status).toBe(429);
    const sent = await db.select().from(messages).where(eq(messages.senderId, asha.id));
    expect(sent).toHaveLength(MAX_MESSAGES_PER_DAY);
  });
});

describe("direct messages: unread", () => {
  it("flags the receiver's conversation until they read it", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await connect(asha, ravi);
    expect(await unread(ravi)).toBe(0);

    await say(asha, ravi);
    expect(await unread(ravi)).toBe(1);
    expect(await unread(asha)).toBe(0);
    expect((await inbox(ravi)).items[0]).toMatchObject({ name: "Asha", unread: true });
    expect((await inbox(asha)).items[0]).toMatchObject({ name: "Ravi", unread: false });

    // More messages in the same conversation still count once.
    await say(asha, ravi);
    expect(await unread(ravi)).toBe(1);

    expect((await api(ravi, "POST", `/messages/${asha.id}/read`)).status).toBe(200);
    expect(await unread(ravi)).toBe(0);
    expect((await inbox(ravi)).items[0]?.unread).toBe(false);

    // A reply flips it for the other side, and is read by its sender.
    await say(ravi, asha);
    expect(await unread(asha)).toBe(1);
    expect(await unread(ravi)).toBe(0);
    expect((await inbox(ravi)).items[0]?.lastMessage.mine).toBe(true);
  });

  it("counts each unread conversation once", async () => {
    const [me, a, b] = [await signIn("Me"), await signIn("A"), await signIn("B")];
    await connect(me, a);
    await connect(me, b);
    await say(a, me);
    await say(b, me);
    expect(await unread(me)).toBe(2);
    await api(me, "POST", `/messages/${a.id}/read`);
    expect(await unread(me)).toBe(1);
  });

  it("does not let one Player read another's conversation", async () => {
    const [asha, ravi, mallory] = [await signIn("Asha"), await signIn("Ravi"), await signIn("Mallory")];
    await connect(asha, ravi);
    await say(asha, ravi);
    expect((await thread(mallory, asha)).items).toEqual([]);
    await api(mallory, "POST", `/messages/${asha.id}/read`);
    expect(await unread(ravi)).toBe(1);
  });
});

describe("direct messages: pagination", () => {
  it("pages a thread newest first", async () => {
    const [asha, ravi] = [await signIn("Asha"), await signIn("Ravi")];
    await connect(asha, ravi);
    const total = DM_PAGE_SIZE + 5;
    const ids: string[] = [];
    for (let i = 0; i < total; i++) {
      ids.push(((await say(asha, ravi).then((r) => r.json())) as { id: string }).id);
    }
    const first = await thread(ravi, asha);
    expect(first.items).toHaveLength(DM_PAGE_SIZE);
    expect(first.nextCursor).not.toBeNull();
    expect(first.items[0]?.id).toBe(ids[total - 1]);

    const second = await thread(ravi, asha, first.nextCursor ?? "");
    expect(second.items).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    expect([...first.items, ...second.items].map((m) => m.id)).toEqual([...ids].reverse());
  });

  it("pages the inbox newest conversation first", async () => {
    const me = await signIn("Me");
    const others: Who[] = [];
    for (let i = 0; i < DM_PAGE_SIZE + 3; i++) {
      const other = await signIn(`P${String(i).padStart(2, "0")}`);
      await connect(me, other);
      others.push(other);
    }
    // Both halves of the pair key order are covered: some senders have smaller ids than me.
    for (const other of others) await say(other, me);
    const first = await inbox(me);
    expect(first.items).toHaveLength(DM_PAGE_SIZE);
    expect(first.items[0]?.name).toBe(`P${String(DM_PAGE_SIZE + 2).padStart(2, "0")}`);
    const second = await inbox(me, first.nextCursor ?? "");
    expect(second.items).toHaveLength(3);
    expect(second.nextCursor).toBeNull();
    const names = [...first.items, ...second.items].map((i) => i.name);
    expect(new Set(names).size).toBe(DM_PAGE_SIZE + 3);
    expect(await unread(me)).toBe(DM_PAGE_SIZE + 3);
  });

  it("moves a conversation to the top when it gets a new message", async () => {
    const [me, a, b] = [await signIn("Me"), await signIn("A"), await signIn("B")];
    await connect(me, a);
    await connect(me, b);
    await say(a, me);
    await say(b, me);
    expect((await inbox(me)).items.map((i) => i.name)).toEqual(["B", "A"]);
    await say(a, me);
    expect((await inbox(me)).items.map((i) => i.name)).toEqual(["A", "B"]);
  });

  it("refuses a bad cursor", async () => {
    const asha = await signIn("Asha");
    expect((await api(asha, "GET", "/messages?after=garbage")).status).toBe(400);
    expect((await api(asha, "GET", "/messages/x?after=garbage")).status).toBe(400);
  });
});
