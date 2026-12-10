import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { players } from "./auth";

/**
 * A Post on LinkedOut. Like headlines, a Post is a template id plus one option id per slot,
 * both from `data/linkedout/`, and its text is rendered on read (no free text in v0.1).
 *
 * `posts_author_created` serves a Player's own posts, the daily post limit and the feed
 * (`author_id in (...)` ordered by `created_at`), each as an index range read.
 */
export const posts = sqliteTable(
  "posts",
  {
    id: text("id").primaryKey(),
    authorId: text("author_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    templateId: text("template_id").notNull(),
    slotValues: text("slot_values", { mode: "json" }).$type<Record<string, string>>().notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("posts_author_created").on(t.authorId, t.createdAt)],
);

/**
 * One reaction per Player per Post (the primary key); changing it updates the row.
 *
 * Reaction counts are not stored on `posts`: a counter costs a second written row on every
 * react, change and unreact, and writes are the scarcest budget. Counting groups the
 * reactions of one page of posts (a primary-key prefix read, a row per reaction) instead.
 */
export const reactions = sqliteTable(
  "reactions",
  {
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.playerId] })],
);
