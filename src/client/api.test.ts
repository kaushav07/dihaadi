import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch, detectWorldResting, getResting, setResting } from "./api";

const resting = { error: "world_resting", resetsAt: "2026-06-11T00:00:00.000Z" };

afterEach(() => {
  vi.unstubAllGlobals();
  setResting(null);
});

describe("detectWorldResting", () => {
  it("detects our 503 world_resting response", async () => {
    const res = Response.json(resting, { status: 503 });
    expect(await detectWorldResting(res)).toEqual(resting);
  });

  it("leaves the body readable for the caller", async () => {
    const res = Response.json(resting, { status: 503 });
    await detectWorldResting(res);
    expect(await res.json()).toEqual(resting);
  });

  it("detects Cloudflare's 429 Error 1027 page and works out the reset itself", async () => {
    const res = new Response("<h1>Error 1027</h1> Worker exceeded free tier limits", { status: 429 });
    const now = Date.UTC(2026, 5, 10, 22, 30);
    expect(await detectWorldResting(res, now)).toEqual(resting);
  });

  it("ignores other responses", async () => {
    expect(await detectWorldResting(Response.json({ ok: true }))).toBeNull();
    expect(await detectWorldResting(Response.json({ error: "other" }, { status: 503 }))).toBeNull();
    expect(await detectWorldResting(new Response("slow down", { status: 429 }))).toBeNull();
    expect(await detectWorldResting(new Response("<html>", { status: 503 }))).toBeNull();
  });
});

describe("apiFetch", () => {
  it("sets the resting state when a limit response arrives", async () => {
    vi.stubGlobal("fetch", async () => Response.json(resting, { status: 503 }));
    const res = await apiFetch("/api/health");
    expect(res.status).toBe(503);
    expect(getResting()).toEqual(resting);
  });

  it("leaves the state alone on success", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ ok: true }));
    await apiFetch("/api/health");
    expect(getResting()).toBeNull();
  });
});
