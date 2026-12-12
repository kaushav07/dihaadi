import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import type { Db } from "../db";
import { sessions } from "../db/schema";
import { createTestDb } from "../db/test-db";
import type { OAuthProvider, ProviderName } from "./providers";
import { hashSessionToken, SESSION_COOKIE } from "./session";
import type { Profile } from "./sign-in";

const DAY = 24 * 60 * 60 * 1000;
const BASE = "https://dihaadi.test";

/** Fake provider: the callback `code` names the provider user id. */
function fakeProvider(name: ProviderName, calls: { code: string; verifier: string }[]): OAuthProvider {
  return {
    authorizationUrl: (state, verifier) => new URL(`https://${name}.example/authorize?state=${state}&v=${verifier}`),
    async profile(code, verifier) {
      calls.push({ code, verifier });
      if (code === "boom") throw new Error("provider down");
      return { provider: name, providerUserId: code, name: `${name} ${code}`, avatarUrl: null } satisfies Profile;
    },
  };
}

let db: Db;
let now: number;
let calls: { code: string; verifier: string }[];
let env: Env;
let jar: Map<string, string>;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  db = createTestDb();
  now = Date.UTC(2026, 0, 1);
  calls = [];
  env = {} as Env;
  jar = new Map();
  let ids = 0;
  app = createApp({
    presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
    identify: async () => null,
    db: () => db,
    oauth: (name) => fakeProvider(name, calls),
    now: () => now,
    newId: () => `p${++ids}`,
  });
});

/** Sends a request with the cookie jar and stores any cookies set in the response. */
async function send(path: string, init: RequestInit = {}) {
  const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const res = await app.request(`${BASE}${path}`, { ...init, headers: { cookie, ...init.headers } }, env);
  for (const header of res.headers.getSetCookie()) {
    const [pair = ""] = header.split(";");
    const [name = "", value = ""] = pair.split("=");
    if (/Max-Age=0/i.test(header) || /Expires=Thu, 01 Jan 1970/i.test(header)) jar.delete(name);
    else jar.set(name, value);
  }
  return res;
}

const devLogin = (name?: string) =>
  send("/api/auth/dev-login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(name ? { name } : {}),
  });

async function oauthSignIn(name: ProviderName, code: string) {
  const start = await send(`/api/auth/${name}`);
  const state = new URL(start.headers.get("location") ?? "").searchParams.get("state");
  return send(`/api/auth/${name}/callback?code=${code}&state=${state}`);
}

describe("dev login", () => {
  it("is disabled unless DEV_LOGIN=1", async () => {
    expect((await devLogin()).status).toBe(404);
    env = { DEV_LOGIN: "true" } as unknown as Env;
    expect((await devLogin()).status).toBe(404);
    expect(await (await send("/api/auth/config")).json()).toEqual({
      providers: { github: false, google: false },
      devLogin: false,
    });
  });

  it("signs in a test Player when enabled", async () => {
    env = { DEV_LOGIN: "1" } as unknown as Env;
    const res = await devLogin("Asha");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: "p1", name: "Asha", avatarUrl: null, providers: ["dev"] });
    expect(await (await send("/api/auth/me")).json()).toMatchObject({ id: "p1", name: "Asha" });
    expect((await send("/api/auth/config").then((r) => r.json())) as object).toMatchObject({ devLogin: true });
  });

  it("stays shut on a public host even with DEV_LOGIN set", async () => {
    env = { DEV_LOGIN: "1" } as unknown as Env;
    const res = await app.request(
      "https://dihaadi.example.workers.dev/api/auth/dev-login",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Asha" }) },
      env,
    );
    expect(res.status).toBe(404);
  });
});

describe("session cookie", () => {
  beforeEach(() => {
    env = { DEV_LOGIN: "1" } as unknown as Env;
  });

  it("is HttpOnly, Secure, SameSite=Lax, site-wide and lasts 30 days", async () => {
    const header = (await devLogin()).headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`));
    expect(header).toMatch(/; HttpOnly/);
    expect(header).toMatch(/; Secure/);
    expect(header).toMatch(/; SameSite=Lax/);
    expect(header).toMatch(/; Path=\//);
    expect(header).toContain(`Expires=${new Date(now + 30 * DAY).toUTCString()}`);
  });

  it("stores only the token's hash in the database", async () => {
    await devLogin();
    const token = jar.get(SESSION_COOKIE) ?? "";
    const rows = await db.select().from(sessions).all();
    expect(rows.map((r) => r.id)).toEqual([await hashSessionToken(token)]);
  });

  it("slides forward when used in the second half of its life, and expires after 30 idle days", async () => {
    await devLogin();
    now += 20 * DAY;
    const res = await send("/api/auth/me");
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().join()).toContain(`Expires=${new Date(now + 30 * DAY).toUTCString()}`);
    expect((await db.select().from(sessions).get())?.expiresAt).toEqual(new Date(now + 30 * DAY));

    now += 30 * DAY;
    expect((await send("/api/auth/me")).status).toBe(401);
    expect(await db.select().from(sessions).all()).toEqual([]);
  });

  it("is removed by logout", async () => {
    await devLogin();
    expect((await send("/api/auth/logout", { method: "POST" })).status).toBe(204);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
    expect(await db.select().from(sessions).all()).toEqual([]);
    expect((await send("/api/auth/me")).status).toBe(401);
  });
});

describe("OAuth", () => {
  it("returns 401 from /me when signed out", async () => {
    const res = await send("/api/auth/me");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
  });

  it("redirects to the provider with state and PKCE cookies scoped to /api/auth", async () => {
    const res = await send("/api/auth/github");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toMatch(/^https:\/\/github\.example\/authorize\?state=/);
    const cookies = res.headers.getSetCookie();
    for (const name of ["oauth_state", "oauth_verifier"]) {
      expect(cookies.find((c) => c.startsWith(`${name}=`))).toMatch(
        /Path=\/api\/auth; .*HttpOnly; Secure; SameSite=Lax/,
      );
    }
  });

  it("creates a Player and a session on callback, passing the PKCE verifier", async () => {
    const res = await oauthSignIn("github", "42");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/");
    expect(calls).toEqual([{ code: "42", verifier: expect.any(String) }]);
    expect(await (await send("/api/auth/me")).json()).toEqual({
      id: "p1",
      name: "github 42",
      avatarUrl: null,
      providers: ["github"],
    });
  });

  it("rejects a callback whose state does not match", async () => {
    await send("/api/auth/github");
    const res = await send("/api/auth/github/callback?code=42&state=forged");
    expect(res.headers.get("location")).toBe("/?auth_error=invalid_state");
    expect(calls).toEqual([]);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
  });

  it("reports a provider failure without signing in", async () => {
    const res = await oauthSignIn("google", "boom");
    expect(res.headers.get("location")).toBe("/?auth_error=provider_failed");
    expect(jar.has(SESSION_COOKIE)).toBe(false);
  });

  it("links a second provider to the signed-in Player", async () => {
    await oauthSignIn("github", "42");
    await oauthSignIn("google", "g7");
    expect(await (await send("/api/auth/me")).json()).toMatchObject({ id: "p1", providers: ["github", "google"] });

    await send("/api/auth/logout", { method: "POST" });
    await oauthSignIn("google", "g7");
    expect(await (await send("/api/auth/me")).json()).toMatchObject({ id: "p1" });
  });

  it("refuses to link an account that already belongs to another Player", async () => {
    await oauthSignIn("google", "g7");
    await send("/api/auth/logout", { method: "POST" });
    await oauthSignIn("github", "42");
    const res = await oauthSignIn("google", "g7");
    expect(res.headers.get("location")).toBe("/?auth_error=account_in_use");
    expect(await (await send("/api/auth/me")).json()).toMatchObject({ id: "p2", providers: ["github"] });
  });

  it("returns 404 for a provider without credentials", async () => {
    app = createApp({
      presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
      identify: async () => null,
      db: () => db,
      oauth: () => null,
      now: () => now,
      newId: () => "p1",
    });
    expect((await send("/api/auth/google")).status).toBe(404);
  });
});
