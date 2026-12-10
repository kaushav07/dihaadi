import { and, count, desc, eq, gte, inArray, lt, or } from "drizzle-orm";
import type { Db } from "../db";
import { endorsements, lives, openToWork, players, profileViews } from "../db/schema";

export const VIEWERS_PAGE_SIZE = 20;
/** How far back "Who viewed your profile" looks. */
export const VIEWERS_WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;

export type Viewer = { id: string; name: string; avatarUrl: string | null; viewedAt: number };
/** Where the viewers list continues: the last item's time and viewer id (newest first). */
export type ViewerCursor = { viewedAt: number; id: string };

/** The UTC calendar day of a timestamp, `YYYY-MM-DD`: the "real day" a view is deduplicated on. */
export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** All D1 access for endorsements, Open to Work and profile views. */
export function ritualStore(db: Db) {
  return {
    /** Endorsement counts per Skill id for a Player; one read per endorsement, from the index. */
    async endorsementCounts(playerId: string): Promise<Record<string, number>> {
      const rows = await db
        .select({ skillId: endorsements.skillId, n: count() })
        .from(endorsements)
        .where(eq(endorsements.playerId, playerId))
        .groupBy(endorsements.skillId);
      return Object.fromEntries(rows.map((r) => [r.skillId, r.n]));
    },

    /** Skill ids of `playerId` that `endorserId` has endorsed. */
    async endorsedBy(endorserId: string, playerId: string): Promise<Set<string>> {
      const rows = await db
        .select({ skillId: endorsements.skillId })
        .from(endorsements)
        .where(and(eq(endorsements.endorserId, endorserId), eq(endorsements.playerId, playerId)));
      return new Set(rows.map((r) => r.skillId));
    },

    /** Whether the Player has this Skill in their Life: only those can be endorsed. */
    async hasSkill(playerId: string, skillId: string): Promise<boolean> {
      const life = await db.select({ skills: lives.skills }).from(lives).where(eq(lives.playerId, playerId)).get();
      return life?.skills[skillId] !== undefined;
    },

    /** Idempotent: endorsing twice keeps one row and writes nothing the second time. */
    async endorse(endorserId: string, playerId: string, skillId: string, now: Date): Promise<void> {
      await db
        .insert(endorsements)
        .values({ endorserId, playerId, skillId, createdAt: now })
        .onConflictDoNothing();
    },

    async unendorse(endorserId: string, playerId: string, skillId: string): Promise<void> {
      await db
        .delete(endorsements)
        .where(
          and(
            eq(endorsements.endorserId, endorserId),
            eq(endorsements.playerId, playerId),
            eq(endorsements.skillId, skillId),
          ),
        );
    },

    async isOpenToWork(playerId: string): Promise<boolean> {
      const row = await db
        .select({ id: openToWork.playerId })
        .from(openToWork)
        .where(eq(openToWork.playerId, playerId))
        .get();
      return row !== undefined;
    },

    /** Which of these Players are Open to Work: one indexed read for a page of search hits. */
    async openToWorkAmong(playerIds: string[]): Promise<Set<string>> {
      if (playerIds.length === 0) return new Set();
      const rows = await db
        .select({ id: openToWork.playerId })
        .from(openToWork)
        .where(inArray(openToWork.playerId, playerIds));
      return new Set(rows.map((r) => r.id));
    },

    /** Switching on twice, or off twice, writes nothing the second time. */
    async setOpenToWork(playerId: string, on: boolean, now: Date): Promise<void> {
      if (on) {
        await db.insert(openToWork).values({ playerId, updatedAt: now }).onConflictDoNothing();
      } else {
        await db.delete(openToWork).where(eq(openToWork.playerId, playerId));
      }
    },

    /** Records a view, at most one row per viewer, viewed Player and UTC day; repeats write nothing. */
    async recordView(viewerId: string, viewedId: string, now: Date): Promise<void> {
      await db
        .insert(profileViews)
        .values({ viewerId, viewedId, day: utcDay(now.getTime()), viewedAt: now })
        .onConflictDoNothing();
    },

    /** Viewers from the last 30 days, newest first; one extra row means there is a next page. */
    async listViewers(viewedId: string, now: number, after?: ViewerCursor): Promise<Viewer[]> {
      const since = new Date(now - VIEWERS_WINDOW_DAYS * DAY_MS);
      const afterCursor = after
        ? or(
            lt(profileViews.viewedAt, new Date(after.viewedAt)),
            and(eq(profileViews.viewedAt, new Date(after.viewedAt)), lt(profileViews.viewerId, after.id)),
          )
        : undefined;
      const rows = await db
        .select({
          id: players.id,
          name: players.name,
          avatarUrl: players.avatarUrl,
          viewedAt: profileViews.viewedAt,
        })
        .from(profileViews)
        .innerJoin(players, eq(players.id, profileViews.viewerId))
        .where(and(eq(profileViews.viewedId, viewedId), gte(profileViews.viewedAt, since), afterCursor))
        .orderBy(desc(profileViews.viewedAt), desc(profileViews.viewerId))
        .limit(VIEWERS_PAGE_SIZE + 1);
      return rows.map((r) => ({ ...r, viewedAt: r.viewedAt.getTime() }));
    },
  };
}
