import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import type { Db } from "../db";
import { checkSession, hashSessionToken, SESSION_COOKIE } from "./session";
import { authStore } from "./store";

/**
 * The signed-in Player for this request, read-only: no cookie changes and no
 * session refresh, so it is safe for WebSocket upgrades and other non-auth routes.
 */
export async function currentPlayer(
  c: Context<{ Bindings: Env }>,
  db: Db,
  now: number,
): Promise<{ id: string; name: string } | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const store = authStore(db);
  const session = await store.getSession(await hashSessionToken(token));
  if (!session || checkSession(session.expiresAt, now).status === "expired") return null;
  const player = await store.getPlayer(session.playerId);
  return player ? { id: player.id, name: player.name } : null;
}
