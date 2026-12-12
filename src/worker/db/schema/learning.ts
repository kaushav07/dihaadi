import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { lives } from "./life";

/**
 * Studying without a Job: a coaching course paid for at the Laxmi Nagar institute, or a sitting
 * of free tutorials on the laptop at home. One row per sitting. It teaches when `ends_at` has
 * passed, worked out on the next read (ADR 0005: no server ticks), and `done_at` is set in the
 * same batch that adds the level, so a sitting can never teach twice. A Player studies one
 * thing at a time: the partial unique index allows one open sitting per Player.
 */
export const studySessions = sqliteTable(
  "study_sessions",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    /** "exam": a UPSC or CAT sitting; its prep is kept in the economy document, not in the Skills. */
    kind: text("kind", { enum: ["course", "self", "exam"] }).notNull(),
    /** A course id, null for self-study, or `track:mode` for an exam sitting. */
    courseId: text("course_id"),
    skillId: text("skill_id").notNull(),
    /** Levels it adds, and the level it can take the Skill to. */
    gain: real("gain").notNull(),
    upTo: real("up_to").notNull(),
    /** Fees paid, in whole rupees (0 for self-study). */
    fee: integer("fee").notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    endsAt: integer("ends_at", { mode: "timestamp_ms" }).notNull(),
    doneAt: integer("done_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("study_sessions_player").on(t.playerId, t.startedAt),
    uniqueIndex("study_sessions_one_open").on(t.playerId).where(sql`${t.doneAt} is null`),
  ],
);

export type StudySessionRow = typeof studySessions.$inferSelect;
