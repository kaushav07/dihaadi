import { type AnyColumn, and, count, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";
import { type HeadlineChoice, renderPost } from "../../shared/linkedout";
import { isScriptedPlayerId, scriptedCharacter } from "../../shared/scripted-characters";
import { isVirtualPostId, type Poster, virtualPosts } from "../../shared/scripted-posts";
import type { Db } from "../db";
import { connections, follows, players, posts, reactions, scriptedCharacters } from "../db/schema";

export const POST_PAGE_SIZE = 20;
/** Posts a Player can make in any rolling 24 hours. */
export const MAX_POSTS_PER_DAY = 10;
/**
 * The feed reads posts from the signed-in Player, plus at most this many of their newest
 * Connections and this many Follows. Everyone beyond the cap is left out of the feed (their
 * profiles still show their posts). Keeps the `author_id in (...)` list under D1's 100
 * bound-parameter limit and the rows read per feed page bounded.
 */
export const FEED_MAX_CONNECTIONS = 25;
export const FEED_MAX_FOLLOWS = 25;
/** The feed only looks this far back, which bounds how many posts a page has to read. */
export const FEED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export type PostCursor = { createdAt: number; id: string };
export type PostView = {
  id: string;
  author: { id: string; name: string; avatarUrl: string | null };
  templateId: string;
  values: Record<string, string>;
  text: string;
  /** The viewer wrote it, so they can delete it. */
  own: boolean;
  createdAt: number;
  reactions: { counts: Record<string, number>; mine: string | null };
  /** Written by a Scripted Character on the World Clock, not stored: it has no reactions. */
  scripted: boolean;
};

type PostRow = {
  id: string;
  authorId: string;
  templateId: string;
  slotValues: Record<string, string>;
  createdAt: Date;
};

/** All D1 access for Posts and reactions. */
export function postStore(db: Db) {
  /** Posts with their authors, reaction counts and the viewer's own reaction: three reads per page. */
  async function hydrate(rows: PostRow[], me: string): Promise<PostView[]> {
    if (rows.length === 0) return [];
    // Virtual Posts are not in `posts`, so nothing can have reacted to them.
    const postIds = rows.map((r) => r.id).filter((id) => !isVirtualPostId(id));
    const [authors, counted, mine] = await Promise.all([
      db
        .select({ id: players.id, name: players.name, avatarUrl: players.avatarUrl })
        .from(players)
        .where(inArray(players.id, [...new Set(rows.map((r) => r.authorId))])),
      postIds.length === 0
        ? []
        : db
            .select({ postId: reactions.postId, kind: reactions.kind, n: count() })
            .from(reactions)
            .where(inArray(reactions.postId, postIds))
            .groupBy(reactions.postId, reactions.kind),
      postIds.length === 0
        ? []
        : db
            .select({ postId: reactions.postId, kind: reactions.kind })
            .from(reactions)
            .where(and(eq(reactions.playerId, me), inArray(reactions.postId, postIds))),
    ]);
    const authorById = new Map(authors.map((a) => [a.id, a]));
    return rows.flatMap((r) => {
      const author = authorById.get(r.authorId);
      const text = renderPost({ templateId: r.templateId, values: r.slotValues });
      if (!author || text === null) return [];
      const counts: Record<string, number> = {};
      for (const c of counted) if (c.postId === r.id) counts[c.kind] = c.n;
      return [
        {
          id: r.id,
          author,
          templateId: r.templateId,
          values: r.slotValues,
          text,
          own: r.authorId === me,
          createdAt: r.createdAt.getTime(),
          reactions: { counts, mine: mine.find((m) => m.postId === r.id)?.kind ?? null },
          scripted: isVirtualPostId(r.id),
        },
      ];
    });
  }

  const after = (cursor?: PostCursor) =>
    cursor
      ? or(
          lt(posts.createdAt, new Date(cursor.createdAt)),
          and(eq(posts.createdAt, new Date(cursor.createdAt)), lt(posts.id, cursor.id)),
        )
      : undefined;

  /**
   * The Scripted Characters among `authorIds`, ready to post. One read of the flag table, and
   * none at all when nobody in the list is a character (the ids are known from the data).
   */
  async function posters(authorIds: string[]): Promise<Poster[]> {
    const ids = authorIds.filter(isScriptedPlayerId);
    if (ids.length === 0) return [];
    const rows = await db.select().from(scriptedCharacters).where(inArray(scriptedCharacters.playerId, ids));
    return rows.flatMap((r) => {
      const c = scriptedCharacter(r.characterId);
      return c ? [{ ...c, retiredAt: r.retiredAt?.getTime() ?? null }] : [];
    });
  }

  /** `rows` (stored Posts) and the virtual Posts of `authorIds`, newest first, one more than a page. */
  async function withVirtual(
    rows: PostRow[],
    authorIds: string[],
    now: number,
    cursor?: PostCursor,
  ): Promise<PostRow[]> {
    const virtual = virtualPosts({
      posters: await posters(authorIds),
      now,
      windowMs: FEED_WINDOW_MS,
      limit: POST_PAGE_SIZE + 1,
      cursor,
    }).map((v) => ({
      id: v.id,
      authorId: v.authorId,
      templateId: v.templateId,
      slotValues: v.slotValues,
      createdAt: new Date(v.createdAt),
    }));
    return [...rows, ...virtual]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1))
      .slice(0, POST_PAGE_SIZE + 1);
  }

  return {
    /**
     * Adds the Post unless its author already made {@link MAX_POSTS_PER_DAY} in the last 24 hours,
     * checked in the same statement, so simultaneous requests cannot slip past the limit together.
     * False if the limit was reached.
     */
    async create(post: { id: string; authorId: string } & HeadlineChoice, now: Date): Promise<boolean> {
      const since = now.getTime() - 86_400_000;
      const rows = await db
        .insert(posts)
        .select(
          sql`select ${post.id}, ${post.authorId}, ${post.templateId}, ${JSON.stringify(post.values)}, ${now.getTime()}
            where (select count(*) from ${posts} where ${posts.authorId} = ${post.authorId}
              and ${posts.createdAt} >= ${since}) < ${MAX_POSTS_PER_DAY}`,
        )
        .returning({ id: posts.id });
      return rows.length > 0;
    },

    /** Posts by `authorId` in the last 24 hours: an index range read of at most the limit. */
    async countRecent(authorId: string, now: Date): Promise<number> {
      const row = await db
        .select({ n: count() })
        .from(posts)
        .where(and(eq(posts.authorId, authorId), gte(posts.createdAt, new Date(now.getTime() - 86_400_000))))
        .get();
      return row?.n ?? 0;
    },

    /** Deletes the Post when `authorId` wrote it; its reactions go with it. */
    async deleteOwn(authorId: string, postId: string): Promise<boolean> {
      const rows = await db
        .delete(posts)
        .where(and(eq(posts.id, postId), eq(posts.authorId, authorId)))
        .returning({ id: posts.id });
      return rows.length > 0;
    },

    async exists(postId: string): Promise<boolean> {
      const row = await db.select({ id: posts.id }).from(posts).where(eq(posts.id, postId)).get();
      return row !== undefined;
    },

    /** Sets or changes the Player's reaction: one row per Player per Post. */
    async react(postId: string, playerId: string, kind: string): Promise<void> {
      await db
        .insert(reactions)
        .values({ postId, playerId, kind })
        .onConflictDoUpdate({ target: [reactions.postId, reactions.playerId], set: { kind } });
    },

    async unreact(postId: string, playerId: string): Promise<void> {
      await db.delete(reactions).where(and(eq(reactions.postId, postId), eq(reactions.playerId, playerId)));
    },

    /** Reaction counts and the viewer's own reaction for one Post. */
    async reactionSummary(postId: string, me: string): Promise<PostView["reactions"]> {
      const [counted, mine] = await Promise.all([
        db
          .select({ kind: reactions.kind, n: count() })
          .from(reactions)
          .where(eq(reactions.postId, postId))
          .groupBy(reactions.kind),
        db
          .select({ kind: reactions.kind })
          .from(reactions)
          .where(and(eq(reactions.postId, postId), eq(reactions.playerId, me)))
          .get(),
      ]);
      return { counts: Object.fromEntries(counted.map((c) => [c.kind, c.n])), mine: mine?.kind ?? null };
    },

    /** Ids whose posts make up `me`'s feed: `me`, then newest Connections, then Follows (capped). */
    async feedAuthors(me: string): Promise<string[]> {
      const side = (mine: AnyColumn, theirs: "requesterId" | "addresseeId") =>
        db
          .select({ id: connections[theirs], createdAt: connections.createdAt })
          .from(connections)
          .where(and(eq(mine, me), eq(connections.status, "accepted")))
          .orderBy(desc(connections.createdAt))
          .limit(FEED_MAX_CONNECTIONS);
      const [asRequester, asAddressee, followed] = await Promise.all([
        side(connections.requesterId, "addresseeId"),
        side(connections.addresseeId, "requesterId"),
        db.select({ id: follows.followeeId }).from(follows).where(eq(follows.followerId, me)).limit(FEED_MAX_FOLLOWS),
      ]);
      const connected = [...asRequester, ...asAddressee]
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, FEED_MAX_CONNECTIONS);
      return [...new Set([me, ...connected.map((c) => c.id), ...followed.map((f) => f.id)])];
    },

    /** One page of the feed, newest first. Returns up to a page and a next cursor. */
    async feed(me: string, now: Date, cursor?: PostCursor): Promise<{ items: PostView[]; next: PostCursor | null }> {
      const authors = await this.feedAuthors(me);
      const rows = await db
        .select()
        .from(posts)
        .where(
          and(
            inArray(posts.authorId, authors),
            gte(posts.createdAt, new Date(now.getTime() - FEED_WINDOW_MS)),
            after(cursor),
          ),
        )
        .orderBy(desc(posts.createdAt), desc(posts.id))
        .limit(POST_PAGE_SIZE + 1);
      return page(await withVirtual(rows, authors, now.getTime(), cursor), me);
    },

    /** One page of a Player's own posts, newest first. */
    async byAuthor(
      authorId: string,
      me: string,
      now: Date,
      cursor?: PostCursor,
    ): Promise<{ items: PostView[]; next: PostCursor | null }> {
      const rows = await db
        .select()
        .from(posts)
        .where(and(eq(posts.authorId, authorId), after(cursor)))
        .orderBy(desc(posts.createdAt), desc(posts.id))
        .limit(POST_PAGE_SIZE + 1);
      return page(await withVirtual(rows, [authorId], now.getTime(), cursor), me);
    },

    /** One Post, for a response right after creating it. */
    async get(postId: string, me: string): Promise<PostView | null> {
      const row = await db.select().from(posts).where(eq(posts.id, postId)).get();
      return row ? ((await hydrate([row], me))[0] ?? null) : null;
    },
  };

  async function page(rows: Parameters<typeof hydrate>[0], me: string) {
    const items = rows.slice(0, POST_PAGE_SIZE);
    const last = items.at(-1);
    const next = rows.length > POST_PAGE_SIZE && last ? { createdAt: last.createdAt.getTime(), id: last.id } : null;
    return { items: await hydrate(items, me), next };
  }
}
