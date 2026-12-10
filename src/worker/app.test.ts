import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { createTestDb } from "./db/test-db";

const env = {
  DB: { prepare: () => ({ first: async () => ({ ok: 1 }) }) },
} as unknown as Env;

const app = createApp({
  presence: () => ({ ping: async () => "pong" }),
  db: () => createTestDb(),
  oauth: () => null,
  now: Date.now,
  newId: () => crypto.randomUUID(),
});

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
