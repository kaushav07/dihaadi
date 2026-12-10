import { describe, expect, it } from "vitest";
import { createApp, type PresenceStub } from "./app";
import { createTestDb } from "./db/test-db";

const env = {
  DB: { prepare: () => ({ first: async () => ({ ok: 1 }) }) },
} as unknown as Env;

const forwarded: { location: string; url: string }[] = [];
const stub = (location: string): PresenceStub => ({
  ping: async () => "pong",
  fetch: async (req) => {
    forwarded.push({ location, url: req.url });
    return new Response("ok");
  },
});

// Fake sign-in for route tests: the "signed-in" Player comes from the query string.
const app = createApp({
  presence: stub,
  identify: async (c) => {
    const playerId = c.req.query("playerId");
    const name = c.req.query("name");
    return playerId && name ? { playerId, name } : null;
  },
  db: () => createTestDb(),
  oauth: () => null,
  now: Date.now,
  newId: () => crypto.randomUUID(),
});
const ws = { headers: { Upgrade: "websocket" } };

describe("api", () => {
  it("reports health of D1 and Presence", async () => {
    const res = await app.request("/api/health", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, db: true, presence: true });
  });

  it("returns JSON 404 for unknown API routes", async () => {
    const res = await app.request("/api/nope", {}, env);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });
});

describe("presence route", () => {
  it("forwards a WebSocket upgrade to the location's room with the identity", async () => {
    const res = await app.request("/api/presence/toggle-hq?playerId=p1&name=Asha&x=1", ws, env);
    expect(res.status).toBe(200);
    const sent = forwarded.at(-1);
    expect(sent?.location).toBe("toggle-hq");
    expect(new URL(sent?.url ?? "").searchParams.get("playerId")).toBe("p1");
    expect(new URL(sent?.url ?? "").searchParams.has("x")).toBe(false);
  });

  it("rejects locations that are not kebab-case", async () => {
    const res = await app.request("/api/presence/Bad_Place?playerId=p1&name=A", ws, env);
    expect(res.status).toBe(400);
  });

  it("requires a WebSocket upgrade", async () => {
    const res = await app.request("/api/presence/toggle-hq?playerId=p1&name=A", {}, env);
    expect(res.status).toBe(426);
  });

  it("rejects unidentified Players", async () => {
    const res = await app.request("/api/presence/toggle-hq", ws, env);
    expect(res.status).toBe(401);
  });
});
