import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Urgency } from "../../../shared/schema/roles";
import { lives } from "./life";

/**
 * Work Items are never stored when they arrive: they are generated from the Player, Job and game day
 * (`src/shared/work/generate.ts`). A row exists only once the Player completes one, so a missed deadline
 * is simply an arrived item with no row. Rows belong to a Life and go with it.
 */
export const workCompletions = sqliteTable(
  "work_completions",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    /** The deterministic Work Item id, e.g. "2027-04-07.1.lz4k9". */
    itemId: text("item_id").notNull(),
    /** Game month the item arrived in, "YYYY-MM", for monthly summaries and Appraisals. */
    gameMonth: text("game_month").notNull(),
    templateId: text("template_id").notNull(),
    urgency: text("urgency", { enum: ["low", "medium", "high", "critical"] })
      .$type<Urgency>()
      .notNull(),
    approachId: text("approach_id").notNull(),
    /** 0-100. */
    quality: integer("quality").notNull(),
    outcome: text("outcome", { enum: ["great", "ok", "sloppy"] }).notNull(),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.playerId, t.itemId] }),
    index("work_completions_player_month").on(t.playerId, t.gameMonth),
  ],
);

export type WorkCompletionRow = typeof workCompletions.$inferSelect;
