import { describe, expect, it, vi } from "vitest";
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

describe("free-tier guardrails", () => {
  const meta = { rows_read: 1500, rows_written: 2 };
  const meteredEnv = {
    DB: {
      prepare: () => {
        const stmt = {
          bind: () => stmt,
          first: async () => ({ ok: 1 }),
          all: async () => ({ results: [{ ok: 1 }], meta }),
        };
        return stmt;
      },
    },
  } as unknown as Env;
  const make = (extra: Partial<Parameters<typeof createApp>[0]>) =>
    createApp({
      presence: () => ({ ping: async () => "pong" }),
      db: () => createTestDb(),
      oauth: () => null,
      now: () => Date.UTC(2026, 5, 10, 22, 30),
      newId: () => crypto.randomUUID(),
      ...extra,
    });

  it("adds no usage headers when the meter is off", async () => {
    const res = await make({}).request("/api/health", {}, env);
    expect(res.headers.get("x-d1-rows-read")).toBeNull();
  });

  it("adds usage headers when the meter is on", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await make({ meter: {} }).request("/api/health", {}, meteredEnv);
    expect(res.headers.get("x-d1-rows-read")).toBe("1500");
    expect(res.headers.get("x-d1-rows-written")).toBe("2");
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("answers 503 world_resting when D1 reports the daily limit", async () => {
    const limitEnv = {
      DB: {
        prepare: () => ({
          first: async () => {
            throw new Error("Your account has exceeded D1's free tier daily row read limit.");
          },
        }),
      },
    } as unknown as Env;
    const res = await make({}).request("/api/health", {}, limitEnv);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "world_resting", resetsAt: "2026-06-11T00:00:00.000Z" });
  });
});
