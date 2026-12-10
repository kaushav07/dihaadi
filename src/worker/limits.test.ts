import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { handleError, isFreeLimitError } from "./limits";

const D1_READ =
  "Your account has exceeded D1's free tier daily row read limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";

describe("isFreeLimitError", () => {
  it("recognises D1 daily read and write limit errors", () => {
    expect(isFreeLimitError(new Error(D1_READ))).toBe(true);
    expect(isFreeLimitError(new Error(D1_READ.replace("read", "write")))).toBe(true);
  });

  it("finds the error inside a wrapped cause", () => {
    const wrapped = new Error("Failed query: select 1", { cause: new Error(D1_READ) });
    expect(isFreeLimitError(wrapped)).toBe(true);
  });

  it("recognises Error 1027", () => {
    expect(isFreeLimitError(new Error("Error 1027: Worker exceeded resource limits"))).toBe(true);
  });

  it("ignores ordinary errors", () => {
    expect(isFreeLimitError(new Error("D1 DB is overloaded"))).toBe(false);
    expect(isFreeLimitError("nope")).toBe(false);
    expect(isFreeLimitError(undefined)).toBe(false);
  });
});

describe("handleError", () => {
  const now = Date.UTC(2026, 5, 10, 22, 30);
  const app = new Hono();
  app.onError(handleError(() => now));
  app.get("/limit", () => {
    throw new Error(D1_READ);
  });
  app.get("/boom", () => {
    throw new Error("kaput");
  });

  it("answers a hit limit with 503 world_resting and the next midnight UTC", async () => {
    const res = await app.request("/limit");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "world_resting", resetsAt: "2026-06-11T00:00:00.000Z" });
  });

  it("keeps other errors as 500", async () => {
    const res = await app.request("/boom");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal_error" });
  });
});
