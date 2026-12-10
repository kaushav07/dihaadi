import { and, asc, eq, gt, gte, lt, or, sql } from "drizzle-orm";
import type { HeadlineChoice } from "../../shared/linkedout";
import type { Db } from "../db";
import { jobs, linkedoutProfiles, lives, playerAchievements, players } from "../db/schema";

export const SEARCH_PAGE_SIZE = 20;

/** The raw parts of a profile; the route turns them into the view the API returns. */
export type ProfileParts = {
  player: { id: string; name: string; avatarUrl: string | null };
  headline: HeadlineChoice | null;
  /** Skill levels keyed by Skill id; empty when the Player has no Life. */
  skills: Record<string, number>;
  achievements: { achievementId: string; earnedAt: Date }[];
};

export type SearchHit = { id: string; name: string; avatarUrl: string | null };

/** Lowercases ASCII only, matching SQLite's `lower()`, which also leaves other letters alone. */
export function asciiLower(s: string): string {
  return s.replace(/[A-Z]/g, (c) => c.toLowerCase());
}

/** All D1 access for LinkedOut profiles. */
export function linkedoutStore(db: Db) {
  return {
    /** Null when there is no such Player. */
    async getProfile(playerId: string): Promise<ProfileParts | null> {
      const player = await db
        .select({ id: players.id, name: players.name, avatarUrl: players.avatarUrl })
        .from(players)
        .where(eq(players.id, playerId))
        .get();
      if (!player) return null;
      const [profile, life, earned] = await Promise.all([
        db.select().from(linkedoutProfiles).where(eq(linkedoutProfiles.playerId, playerId)).get(),
        db.select({ skills: lives.skills }).from(lives).where(eq(lives.playerId, playerId)).get(),
        db
          .select({ achievementId: playerAchievements.achievementId, earnedAt: playerAchievements.earnedAt })
          .from(playerAchievements)
          .where(eq(playerAchievements.playerId, playerId))
          .orderBy(asc(playerAchievements.earnedAt), asc(playerAchievements.achievementId)),
      ]);
      return {
        player,
        headline: profile ? { templateId: profile.headlineTemplateId, values: profile.headlineValues } : null,
        skills: life?.skills ?? {},
        achievements: earned,
      };
    },

    async setHeadline(playerId: string, headline: HeadlineChoice, now: Date): Promise<void> {
      const values = { headlineTemplateId: headline.templateId, headlineValues: headline.values, updatedAt: now };
      await db
        .insert(linkedoutProfiles)
        .values({ playerId, ...values })
        .onConflictDoUpdate({ target: linkedoutProfiles.playerId, set: values });
    },

    /**
     * Players whose name starts with `prefix` (case-insensitive for ASCII), in name order, one
     * page at a time. Uses the `players_name_lower` index as a range scan, so it reads about
     * one page of rows. `after` is the last hit of the previous page. With `companyId`, only
     * Players whose current Job is at that Company; an empty prefix then matches everyone there.
     */
    async searchByName(
      prefix: string,
      after?: { lowerName: string; id: string },
      companyId?: string,
    ): Promise<SearchHit[]> {
      const lower = asciiLower(prefix);
      const lowerName = sql<string>`lower(${players.name})`;
      const inRange = and(gte(lowerName, lower), lt(lowerName, `${lower}￿`));
      const afterCursor = after
        ? or(gt(lowerName, after.lowerName), and(eq(lowerName, after.lowerName), gt(players.id, after.id)))
        : undefined;
      const select = db.select({ id: players.id, name: players.name, avatarUrl: players.avatarUrl }).from(players);
      // With a Company, join its Jobs (the `jobs_company` index) and keep those in range.
      const from = companyId
        ? select.innerJoin(jobs, and(eq(jobs.playerId, players.id), eq(jobs.companyId, companyId)))
        : select;
      return from
        .where(and(inRange, afterCursor))
        .orderBy(lowerName, asc(players.id))
        .limit(SEARCH_PAGE_SIZE + 1);
    },
  };
}
