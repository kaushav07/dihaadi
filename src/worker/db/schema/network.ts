import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { players } from "./auth";

/**
 * A connection between two Players on LinkedOut: a pending request, or an accepted connection.
 * Declining, withdrawing and removing all delete the row, so a pair can start over.
 *
 * The primary key is the pair key: the two Player ids sorted and joined (see `pairKey` in
 * `linkedout/network-store.ts`). Sorting makes the pair unique regardless of who asked, so a
 * request in the opposite direction is a duplicate and the database refuses it.
 *
 * The indexes end in `created_at, pair_key` so counts, listings and cursor paging all read
 * from the index alone, one page at a time.
 */
export const connections = sqliteTable(
  "connections",
  {
    pairKey: text("pair_key").primaryKey(),
    requesterId: text("requester_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    addresseeId: text("addressee_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["pending", "accepted"] }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    respondedAt: integer("responded_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("connections_requester").on(t.requesterId, t.status, t.createdAt, t.pairKey),
    index("connections_addressee").on(t.addresseeId, t.status, t.createdAt, t.pairKey),
  ],
);

/** One-way follow: no approval needed and no connection required. */
export const follows = sqliteTable(
  "follows",
  {
    followerId: text("follower_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    followeeId: text("followee_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.followerId, t.followeeId] }),
    // Follower counts: who follows a Player.
    index("follows_followee").on(t.followeeId, t.followerId),
  ],
);
