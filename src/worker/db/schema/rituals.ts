import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { players } from "./auth";

/**
 * A Connection's vouch for a Skill another Player has. The Skill id comes from `data/skills/`.
 * One per endorser, Player and Skill (the primary key); un-endorsing deletes the row.
 * The index ends in the endorser so per-Skill counts read the index alone.
 */
export const endorsements = sqliteTable(
  "endorsements",
  {
    endorserId: text("endorser_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    skillId: text("skill_id").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.endorserId, t.playerId, t.skillId] }),
    index("endorsements_player").on(t.playerId, t.skillId, t.endorserId),
  ],
);

/**
 * Players who are Open to Work. A row means yes; turning it off deletes the row, so a Player
 * can switch it on before they have chosen a headline (the profile row only exists after that).
 * Visible on the public profile and in search; HR will see it too once the HR Role exists.
 */
export const openToWork = sqliteTable("open_to_work", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => players.id, { onDelete: "cascade" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/**
 * "Who viewed your profile": one row per viewer, viewed Player and UTC day. `day` is the primary
 * key's third part, so repeat views the same day hit the conflict and write nothing; `viewedAt` is
 * the first view of that day. The index serves the last-30-days list, newest first.
 */
export const profileViews = sqliteTable(
  "profile_views",
  {
    viewedId: text("viewed_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    viewerId: text("viewer_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    /** UTC calendar day, `YYYY-MM-DD`. */
    day: text("day").notNull(),
    viewedAt: integer("viewed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.viewedId, t.viewerId, t.day] }),
    index("profile_views_recent").on(t.viewedId, t.viewedAt, t.viewerId),
  ],
);
