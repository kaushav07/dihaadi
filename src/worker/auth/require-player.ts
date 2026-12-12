import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import type { Db } from "../db";
import { checkSession, cookieOptions, hashSessionToken, isHttps, SESSION_COOKIE } from "./session";
import { authStore } from "./store";

/** What session lookup needs from the outside world. */
export type SessionDeps = {
  db: (env: Env) => Db;
  now: () => number;
  /** A uniform [0,1) roll for chance the client must not know (the Worker uses crypto; tests inject one). */
  random?: () => number;
};

type C = Context<{ Bindings: Env; Variables?: never }> | Context<{ Bindings: Env; Variables: { playerId: string } }>;

export function clearSessionCookie(c: C) {
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: isHttps(c.req.url) });
}

/** The signed-in session, if any. Expired sessions are removed; old ones slide forward. */
export async function loadSession(c: C, deps: SessionDeps): Promise<{ id: string; playerId: string } | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const store = authStore(deps.db(c.env));
  const id = await hashSessionToken(token);
  const session = await store.getSession(id);
  const check = session ? checkSession(session.expiresAt, deps.now()) : null;
  if (!session || !check || check.status === "expired") {
    if (session) await store.deleteSession(id);
    clearSessionCookie(c);
    return null;
  }
  if (check.status === "refresh") {
    await store.extendSession(id, check.expiresAt);
    setCookie(c, SESSION_COOKIE, token, cookieOptions(check.expiresAt, isHttps(c.req.url)));
  }
  return { id, playerId: session.playerId };
}

/** Rejects with 401 unless signed in; otherwise puts the Player's id on the context as `playerId`. */
export function requirePlayer(deps: SessionDeps) {
  return createMiddleware<{ Bindings: Env; Variables: { playerId: string } }>(async (c, next) => {
    const session = await loadSession(c, deps);
    if (!session) return c.json({ error: "unauthorized" }, 401);
    c.set("playerId", session.playerId);
    await next();
  });
}
