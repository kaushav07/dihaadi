import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { lives } from "./life";

/**
 * A side quest a Player took on, once per quest per game day. `game_day` is the World Clock date
 * ("2027-4-8"), so the same quest can be done again tomorrow. `reward` is the rupees paid when
 * it was marked done (0 while only accepted).
 */
export const sideQuests = sqliteTable(
  "side_quests",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    questId: text("quest_id").notNull(),
    gameDay: text("game_day").notNull(),
    status: text("status", { enum: ["accepted", "done"] }).notNull(),
    acceptedAt: integer("accepted_at", { mode: "timestamp_ms" }).notNull(),
    doneAt: integer("done_at", { mode: "timestamp_ms" }),
    reward: integer("reward").notNull().default(0),
    /** Act objectives: how many times the Player has done the act today. */
    progress: integer("progress").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.questId, t.gameDay] })],
);

export type SideQuestRow = typeof sideQuests.$inferSelect;
