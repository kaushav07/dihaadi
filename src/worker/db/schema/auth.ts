import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** A Player: one person with one Life, however many sign-in providers they link. */
export const players = sqliteTable("players", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  avatarUrl: text("avatar_url"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});
