import { generateCodeVerifier, generateState } from "arctic";
import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { Db } from "../db";
import { type OAuthProvider, PROVIDERS, type ProviderName, providerConfigured } from "./providers";
import { clearSessionCookie, loadSession as loadSessionFor } from "./require-player";
import {
  cookieOptions,
  generateSessionToken,
  hashSessionToken,
  isHttps,
  newSessionExpiry,
  SESSION_COOKIE,
} from "./session";
import { type Profile, signIn } from "./sign-in";
import { authStore } from "./store";

/** What auth needs from the outside world, injected so tests can fake it. */
export type AuthDeps = {
  db: (env: Env) => Db;
  oauth: (name: ProviderName, env: Env, redirectUri: string) => OAuthProvider | null;
  now: () => number;
  newId: () => string;
};

type C = Context<{ Bindings: Env }>;

const STATE_COOKIE = "oauth_state";
const VERIFIER_COOKIE = "oauth_verifier";
const OAUTH_COOKIE_TTL_MS = 10 * 60 * 1000;
const OAUTH_COOKIE_PATH = "/api/auth";

const DevLoginBody = z.object({ name: z.string().trim().min(1).max(40).default("Dev Player") });

/**
 * Dev login needs both the DEV_LOGIN=1 setting and a local address, so a stray production secret
 * alone can never open it on workers.dev.
 */
export function devLoginEnabled(env: Env, url: string): boolean {
  if ((env as { DEV_LOGIN?: string }).DEV_LOGIN !== "1") return false;
  const host = new URL(url).hostname;
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]" ||
    host.endsWith(".localhost") ||
    host.endsWith(".test")
  );
}

export function authRoutes(deps: AuthDeps) {
  const app = new Hono<{ Bindings: Env }>();
  const store = (c: C) => authStore(deps.db(c.env));

  const loadSession = (c: C) => loadSessionFor(c, deps);

  async function startSession(c: C, playerId: string): Promise<void> {
    const token = generateSessionToken();
    const now = deps.now();
    const expiresAt = newSessionExpiry(now);
    await store(c).createSession(await hashSessionToken(token), playerId, expiresAt, new Date(now));
    setCookie(c, SESSION_COOKIE, token, cookieOptions(expiresAt, isHttps(c.req.url)));
  }

  function provider(c: C, name: ProviderName): OAuthProvider | null {
    const redirectUri = `${new URL(c.req.url).origin}/api/auth/${name}/callback`;
    return deps.oauth(name, c.env, redirectUri);
  }

  /** Signs in (or links) and redirects home, with ?auth_error=… on failure. */
  async function finishSignIn(c: C, profile: Profile) {
    const session = await loadSession(c);
    const result = await signIn(store(c), profile, session?.playerId ?? null, {
      now: new Date(deps.now()),
      newId: deps.newId,
    });
    if (!result.ok) return result;
    if (session?.playerId !== result.playerId) {
      if (session) await store(c).deleteSession(session.id);
      await startSession(c, result.playerId);
    }
    return result;
  }

  app.get("/config", (c) =>
    c.json({
      providers: Object.fromEntries(PROVIDERS.map((p) => [p, providerConfigured(p, c.env)])),
      devLogin: devLoginEnabled(c.env, c.req.url),
    }),
  );

  app.get("/me", async (c) => {
    const session = await loadSession(c);
    const player = session ? await store(c).getPlayer(session.playerId) : null;
    if (!player) return c.json({ error: "unauthorized" }, 401);
    return c.json(player);
  });

  app.post("/logout", async (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (token) await store(c).deleteSession(await hashSessionToken(token));
    clearSessionCookie(c);
    return c.body(null, 204);
  });

  app.post("/dev-login", async (c) => {
    if (!devLoginEnabled(c.env, c.req.url)) return c.json({ error: "not_found" }, 404);
    const body = DevLoginBody.safeParse(await c.req.json().catch(() => ({})));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const { name } = body.data;
    const profile: Profile = { provider: "dev", providerUserId: name.toLowerCase(), name, avatarUrl: null };
    // Dev login always switches to the named test Player rather than linking.
    const old = getCookie(c, SESSION_COOKIE);
    if (old) await store(c).deleteSession(await hashSessionToken(old));
    const result = await signIn(store(c), profile, null, { now: new Date(deps.now()), newId: deps.newId });
    if (!result.ok) return c.json({ error: result.error }, 409);
    await startSession(c, result.playerId);
    return c.json(await store(c).getPlayer(result.playerId));
  });

  for (const name of PROVIDERS) {
    app.get(`/${name}`, (c) => {
      const p = provider(c, name);
      if (!p) return c.json({ error: "provider_not_configured" }, 404);
      const state = generateState();
      const verifier = generateCodeVerifier();
      const opts = {
        ...cookieOptions(new Date(deps.now() + OAUTH_COOKIE_TTL_MS), isHttps(c.req.url)),
        path: OAUTH_COOKIE_PATH,
      };
      setCookie(c, STATE_COOKIE, state, opts);
      setCookie(c, VERIFIER_COOKIE, verifier, opts);
      return c.redirect(p.authorizationUrl(state, verifier).toString(), 302);
    });

    app.get(`/${name}/callback`, async (c) => {
      const p = provider(c, name);
      if (!p) return c.json({ error: "provider_not_configured" }, 404);
      const { code, state } = c.req.query();
      const storedState = getCookie(c, STATE_COOKIE);
      const verifier = getCookie(c, VERIFIER_COOKIE);
      deleteCookie(c, STATE_COOKIE, { path: OAUTH_COOKIE_PATH, secure: isHttps(c.req.url) });
      deleteCookie(c, VERIFIER_COOKIE, { path: OAUTH_COOKIE_PATH, secure: isHttps(c.req.url) });
      if (!code || !state || !verifier || state !== storedState) return c.redirect("/?auth_error=invalid_state", 302);

      let profile: Profile;
      try {
        profile = await p.profile(code, verifier);
      } catch {
        return c.redirect("/?auth_error=provider_failed", 302);
      }
      const result = await finishSignIn(c, profile);
      return c.redirect(result.ok ? "/" : `/?auth_error=${result.error}`, 302);
    });
  }

  return app;
}
