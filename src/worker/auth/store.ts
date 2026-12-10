import { and, eq } from "drizzle-orm";
import type { Db } from "../db";
import { oauthAccounts, type Player, type Provider, players, sessions } from "../db/schema";

/** A Player as the API returns it, with the providers they can sign in with. */
export type PlayerView = Pick<Player, "id" | "name" | "avatarUrl"> & { providers: Provider[] };

/** All D1 access for sign-in and sessions. */
export function authStore(db: Db) {
  return {
    async playerIdForAccount(provider: Provider, providerUserId: string): Promise<string | null> {
      const row = await db
        .select({ playerId: oauthAccounts.playerId })
        .from(oauthAccounts)
        .where(and(eq(oauthAccounts.provider, provider), eq(oauthAccounts.providerUserId, providerUserId)))
        .get();
      return row?.playerId ?? null;
    },

    async createPlayer(player: Pick<Player, "id" | "name" | "avatarUrl">, now: Date): Promise<void> {
      await db.insert(players).values({ ...player, createdAt: now });
    },

    async linkAccount(playerId: string, provider: Provider, providerUserId: string, now: Date): Promise<void> {
      await db.insert(oauthAccounts).values({ playerId, provider, providerUserId, createdAt: now });
    },

    async getPlayer(playerId: string): Promise<PlayerView | null> {
      const player = await db
        .select({ id: players.id, name: players.name, avatarUrl: players.avatarUrl })
        .from(players)
        .where(eq(players.id, playerId))
        .get();
      if (!player) return null;
      const accounts = await db
        .select({ provider: oauthAccounts.provider })
        .from(oauthAccounts)
        .where(eq(oauthAccounts.playerId, playerId))
        .all();
      return { ...player, providers: accounts.map((a) => a.provider).sort() };
    },

    async createSession(id: string, playerId: string, expiresAt: Date, now: Date): Promise<void> {
      await db.insert(sessions).values({ id, playerId, expiresAt, createdAt: now });
    },

    async getSession(id: string): Promise<{ playerId: string; expiresAt: Date } | null> {
      const row = await db
        .select({ playerId: sessions.playerId, expiresAt: sessions.expiresAt })
        .from(sessions)
        .where(eq(sessions.id, id))
        .get();
      return row ?? null;
    },

    async extendSession(id: string, expiresAt: Date): Promise<void> {
      await db.update(sessions).set({ expiresAt }).where(eq(sessions.id, id));
    },

    async deleteSession(id: string): Promise<void> {
      await db.delete(sessions).where(eq(sessions.id, id));
    },
  };
}

export type AuthStore = ReturnType<typeof authStore>;
