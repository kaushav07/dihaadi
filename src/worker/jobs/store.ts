import { and, desc, eq, inArray, lte, sql } from "drizzle-orm";
import { type AtsDecision, offerExpiresAt } from "../../shared/jobs/ats";
import type { JobPosting } from "../../shared/jobs/postings";
import type { Stint } from "../../shared/linkedout";
import type { Db } from "../db";
import { type JobApplicationRow, type JobRow, jobApplications, jobHistory, jobs, lives } from "../db/schema";

/** How many applications the list returns, newest first. */
export const APPLICATIONS_LIMIT = 50;

/** All D1 access for Jobs and applications. */
export function jobsStore(db: Db) {
  return {
    /** The Player's Skills, or null when they have no Life. */
    async lifeSkills(playerId: string): Promise<Record<string, number> | null> {
      const life = await db.select({ skills: lives.skills }).from(lives).where(eq(lives.playerId, playerId)).get();
      return life?.skills ?? null;
    },

    async currentJob(playerId: string): Promise<JobRow | null> {
      return (await db.select().from(jobs).where(eq(jobs.playerId, playerId)).get()) ?? null;
    },

    /** Every Job the Player has had, the current one last, for Tenure. */
    async stints(playerId: string): Promise<Stint[]> {
      const [past, current] = await Promise.all([
        db
          .select({ companyId: jobHistory.companyId, startedAt: jobHistory.startedAt, endedAt: jobHistory.endedAt })
          .from(jobHistory)
          .where(eq(jobHistory.playerId, playerId)),
        db
          .select({ companyId: jobs.companyId, startedAt: jobs.startedAt })
          .from(jobs)
          .where(eq(jobs.playerId, playerId))
          .get(),
      ]);
      return [
        ...past.map((s) => ({
          companyId: s.companyId,
          startedAt: s.startedAt.getTime(),
          endedAt: s.endedAt.getTime(),
        })),
        ...(current ? [{ companyId: current.companyId, startedAt: current.startedAt.getTime(), endedAt: null }] : []),
      ];
    },

    async applications(playerId: string): Promise<JobApplicationRow[]> {
      return db
        .select()
        .from(jobApplications)
        .where(eq(jobApplications.playerId, playerId))
        .orderBy(desc(jobApplications.appliedAt), desc(jobApplications.id))
        .limit(APPLICATIONS_LIMIT);
    },

    async application(playerId: string, id: string): Promise<JobApplicationRow | null> {
      const row = await db
        .select()
        .from(jobApplications)
        .where(and(eq(jobApplications.playerId, playerId), eq(jobApplications.id, id)))
        .get();
      return row ?? null;
    },

    /** The Player's application status for each of these Postings they applied to. */
    async statusesFor(playerId: string, postingIds: string[]): Promise<Map<string, string>> {
      if (postingIds.length === 0) return new Map();
      const rows = await db
        .select({ postingId: jobApplications.postingId, status: jobApplications.status })
        .from(jobApplications)
        .where(and(eq(jobApplications.playerId, playerId), inArray(jobApplications.postingId, postingIds)));
      return new Map(rows.map((r) => [r.postingId, r.status]));
    },

    async pendingCount(playerId: string): Promise<number> {
      const rows = await db
        .select({ id: jobApplications.id })
        .from(jobApplications)
        .where(and(eq(jobApplications.playerId, playerId), eq(jobApplications.status, "pending")));
      return rows.length;
    },

    /** Pending applications whose ATS decision is due at `now`. */
    async duePending(playerId: string, now: Date): Promise<JobApplicationRow[]> {
      return db
        .select()
        .from(jobApplications)
        .where(
          and(
            eq(jobApplications.playerId, playerId),
            eq(jobApplications.status, "pending"),
            lte(jobApplications.decidesAt, now),
          ),
        );
    },

    /** Offers that have run out at `now`. */
    async expiredOffers(playerId: string, now: Date): Promise<{ id: string }[]> {
      return db
        .select({ id: jobApplications.id })
        .from(jobApplications)
        .where(
          and(
            eq(jobApplications.playerId, playerId),
            eq(jobApplications.status, "offered"),
            lte(jobApplications.offerExpiresAt, now),
          ),
        );
    },

    /** Records the ATS decision on a still-pending application; an Offer past its expiry is recorded as expired. */
    async decide(app: JobApplicationRow, decision: AtsDecision, now: Date): Promise<void> {
      const offered = decision.outcome === "offered";
      const expiresAt = offered ? new Date(offerExpiresAt(app.decidesAt.getTime())) : null;
      const status = offered ? (expiresAt && expiresAt <= now ? "expired" : "offered") : "rejected";
      await db
        .update(jobApplications)
        .set({ status, atsScore: decision.score, atsReason: decision.reason, offerExpiresAt: expiresAt })
        .where(and(eq(jobApplications.id, app.id), eq(jobApplications.status, "pending")));
    },

    async expire(ids: string[]): Promise<void> {
      if (ids.length === 0) return;
      await db
        .update(jobApplications)
        .set({ status: "expired" })
        .where(and(inArray(jobApplications.id, ids), eq(jobApplications.status, "offered")));
    },

    /**
     * Applies to a Posting, if the Player has fewer than `maxPending` pending applications. The
     * count and the insert are one statement (INSERT … SELECT … WHERE count < cap), so simultaneous
     * applications cannot all pass the cap. One application per Posting, ever.
     */
    async apply(
      app: { id: string; playerId: string; posting: JobPosting; appliedAt: Date; decidesAt: Date },
      maxPending: number,
    ): Promise<"applied" | "already_applied" | "too_many_pending"> {
      const pending = sql`(select count(*) from ${jobApplications}
        where ${jobApplications.playerId} = ${app.playerId} and ${jobApplications.status} = 'pending')`;
      const rows = await db
        .insert(jobApplications)
        .select(
          sql`select ${app.id}, ${app.playerId}, ${app.posting.id}, ${app.posting.companyId}, ${JSON.stringify(app.posting)},
            ${app.appliedAt.getTime()}, ${app.decidesAt.getTime()}, 'pending', null, null, null
            where ${pending} < ${maxPending}`,
        )
        .onConflictDoNothing()
        .returning({ id: jobApplications.id });
      if (rows.length > 0) return "applied";
      const existing = await db
        .select({ id: jobApplications.id })
        .from(jobApplications)
        .where(and(eq(jobApplications.playerId, app.playerId), eq(jobApplications.postingId, app.posting.id)))
        .get();
      return existing ? "already_applied" : "too_many_pending";
    },

    /**
     * Starts the Job from an accepted Offer. Returns false if the Player already has a Job.
     * The Job row goes in first, so a race between two accepts leaves one Job and one Offer still open.
     */
    async startJob(job: JobRow, applicationId: string): Promise<boolean> {
      const rows = await db.insert(jobs).values(job).onConflictDoNothing().returning({ id: jobs.playerId });
      if (rows.length === 0) return false;
      await db
        .update(jobApplications)
        .set({ status: "accepted" })
        .where(and(eq(jobApplications.id, applicationId), eq(jobApplications.playerId, job.playerId)));
      return true;
    },
  };
}
