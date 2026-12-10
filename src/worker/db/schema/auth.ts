import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** A Player: one person with one Life, however many sign-in providers they link. */
export const players = sqliteTable(
  "players",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    avatarUrl: text("avatar_url"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  // LinkedOut search: case-insensitive name prefix, in name order.
  (t) => [index("players_name_lower").on(sql`lower(${t.name})`, t.id)],
);

/** A sign-in identity at a provider. Each one belongs to exactly one Player. */
export const oauthAccounts = sqliteTable(
  "oauth_accounts",
  {
    provider: text("provider", { enum: ["github", "google", "dev"] }).notNull(),
    providerUserId: text("provider_user_id").notNull(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.providerUserId] }),
    // A Player links at most one account per provider.
    uniqueIndex("oauth_accounts_player_provider").on(t.playerId, t.provider),
  ],
);

/**
 * A signed-in browser. The id is the SHA-256 hash of the cookie token, so a
 * leaked database cannot be used to sign in.
 */
export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("sessions_player").on(t.playerId)],
);

export type Player = typeof players.$inferSelect;
export type Provider = (typeof oauthAccounts.$inferSelect)["provider"];
