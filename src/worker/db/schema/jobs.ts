import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { JobPosting } from "../../../shared/jobs/postings";
import type { WorkSchedule } from "../../../shared/schema/companies";
import { lives } from "./life";

/**
 * Jobs belong to a Life: every table here references `lives.player_id` with
 * `on delete cascade`, so starting over erases them too.
 *
 * Job Postings are not stored; they are generated from Company data and the game month
 * (`src/shared/jobs/postings.ts`). An application keeps a snapshot of the Posting it was
 * made to, so later edits to Company data do not change what the Player applied for.
 */
export const applicationStatuses = ["pending", "rejected", "offered", "accepted", "expired"] as const;
export type ApplicationStatus = (typeof applicationStatuses)[number];

export const jobApplications = sqliteTable(
  "job_applications",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    postingId: text("posting_id").notNull(),
    companyId: text("company_id").notNull(),
    posting: text("posting", { mode: "json" }).$type<JobPosting>().notNull(),
    appliedAt: integer("applied_at", { mode: "timestamp_ms" }).notNull(),
    /** When the ATS decides, if no HR Player has (ADR 0001). Resolved lazily on read. */
    decidesAt: integer("decides_at", { mode: "timestamp_ms" }).notNull(),
    status: text("status", { enum: applicationStatuses }).notNull(),
    atsScore: integer("ats_score"),
    atsReason: text("ats_reason"),
    /** Set when the ATS makes an Offer. */
    offerExpiresAt: integer("offer_expires_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    // One application per Posting per Player, ever: a Posting only lasts its game month.
    uniqueIndex("job_applications_player_posting").on(t.playerId, t.postingId),
    index("job_applications_player_status").on(t.playerId, t.status),
  ],
);

/** The Player's current Job; at most one in v0.1. */
export const jobs = sqliteTable(
  "jobs",
  {
    playerId: text("player_id")
      .primaryKey()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    companyId: text("company_id").notNull(),
    roleId: text("role_id").notNull(),
    level: text("level").notNull(),
    /** The Company's title for the Level when the Job started. */
    title: text("title").notNull(),
    ctc: integer("ctc").notNull(),
    workSchedule: text("work_schedule", { mode: "json" }).$type<WorkSchedule>().notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    /** Game date the Job started, "YYYY-MM-DD". */
    startedGameDate: text("started_game_date").notNull(),
  },
  (t) => [index("jobs_company").on(t.companyId)],
);

/** Jobs a Player has left, for Tenure. Rows are added when a Job ends (post-v0.1: resigning, layoffs). */
export const jobHistory = sqliteTable(
  "job_history",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    companyId: text("company_id").notNull(),
    roleId: text("role_id").notNull(),
    level: text("level").notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("job_history_player").on(t.playerId)],
);

export type JobApplicationRow = typeof jobApplications.$inferSelect;
export type JobRow = typeof jobs.$inferSelect;
export type JobHistoryRow = typeof jobHistory.$inferSelect;
