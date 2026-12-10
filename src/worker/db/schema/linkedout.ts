import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { players } from "./auth";

/**
 * A Player's LinkedOut profile. The row is created the first time they choose a
 * headline; until then the profile shows the default headline.
 *
 * Free text is not allowed in v0.1 (no reporting or blocking yet), so a headline is
 * a template id plus one option id per slot, both from `data/linkedout/`. The text is
 * rendered on read, so editing a template's wording updates every profile.
 *
 * Later LinkedOut tables (connections, posts, DMs, endorsements) get their own
 * tables keyed by Player id; nothing here needs to change for them.
 */
export const linkedoutProfiles = sqliteTable("linkedout_profiles", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => players.id, { onDelete: "cascade" }),
  headlineTemplateId: text("headline_template_id").notNull(),
  headlineValues: text("headline_values", { mode: "json" }).$type<Record<string, string>>().notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** An Achievement a Player has earned. The definition lives in `data/linkedout/achievements.json`. */
export const playerAchievements = sqliteTable(
  "player_achievements",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    achievementId: text("achievement_id").notNull(),
    earnedAt: integer("earned_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.achievementId] })],
);

export type LinkedoutProfileRow = typeof linkedoutProfiles.$inferSelect;
export type PlayerAchievementRow = typeof playerAchievements.$inferSelect;
