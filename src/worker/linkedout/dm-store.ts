import { and, count, desc, eq, gte, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { DmChoice } from "../../shared/linkedout";
import type { Db } from "../db";
import { conversations, messages, players } from "../db/schema";
import { pairKey } from "./network-store";

export const DM_PAGE_SIZE = 20;
/** Most messages one Player can send per UTC day (resets with the free-tier limits). */
export const MAX_MESSAGES_PER_DAY = 30;

/** An inbox row: the other Player, the latest message, and whether it is unread for `me`. */
export type ConversationItem = {
  otherId: string;
  name: string;
  avatarUrl: string | null;
  lastMessageAt: number;
  lastSenderId: string;
  last: DmChoice;
  unread: boolean;
  key: string;
};

export type MessageItem = { id: string; senderId: string; createdAt: number } & DmChoice;

/** Where an inbox continues: the last item's time and pair key (newest first). */
export type InboxCursor = { lastMessageAt: number; key: string };
export type ThreadCursor = { createdAt: number; id: string };

export function startOfUtcDay(ms: number): number {
  return ms - (ms % 86_400_000);
}

/** All D1 access for direct messages. */
export function dmStore(db: Db) {
  /** Which side of the pair `me` is, and what that side's columns are. */
  const side = (me: string, other: string) => (me < other ? "low" : "high");

  /** One side of the inbox: conversations where `me` is the low or the high Player. */
  async function inboxSide(
    me: string,
    mine: "low" | "high",
    after: InboxCursor | undefined,
  ): Promise<ConversationItem[]> {
    const myId = mine === "low" ? conversations.lowId : conversations.highId;
    const theirId = mine === "low" ? conversations.highId : conversations.lowId;
    const myRead = mine === "low" ? conversations.lowLastReadAt : conversations.highLastReadAt;
    const afterCursor = after
      ? or(
          lt(conversations.lastMessageAt, new Date(after.lastMessageAt)),
          and(eq(conversations.lastMessageAt, new Date(after.lastMessageAt)), lt(conversations.pairKey, after.key)),
        )
      : undefined;
    const rows = await db
      .select({
        otherId: players.id,
        name: players.name,
        avatarUrl: players.avatarUrl,
        lastMessageAt: conversations.lastMessageAt,
        lastSenderId: conversations.lastSenderId,
        templateId: conversations.lastTemplateId,
        values: conversations.lastValues,
        readAt: myRead,
        key: conversations.pairKey,
      })
      .from(conversations)
      .innerJoin(players, eq(players.id, theirId))
      .where(and(eq(myId, me), afterCursor))
      .orderBy(desc(conversations.lastMessageAt), desc(conversations.pairKey))
      .limit(DM_PAGE_SIZE + 1);
    return rows.map((r) => ({
      otherId: r.otherId,
      name: r.name,
      avatarUrl: r.avatarUrl,
      lastMessageAt: r.lastMessageAt.getTime(),
      lastSenderId: r.lastSenderId,
      last: { templateId: r.templateId, values: r.values },
      unread: r.lastSenderId !== me && (r.readAt === null || r.readAt < r.lastMessageAt),
      key: r.key,
    }));
  }

  /** Conversations `me` has not read, on one side: someone else sent the latest message after `me` last read. */
  async function unreadSide(me: string, mine: "low" | "high"): Promise<number> {
    const myId = mine === "low" ? conversations.lowId : conversations.highId;
    const myRead = mine === "low" ? conversations.lowLastReadAt : conversations.highLastReadAt;
    const row = await db
      .select({ n: count() })
      .from(conversations)
      .where(
        and(
          eq(myId, me),
          ne(conversations.lastSenderId, me),
          or(isNull(myRead), lt(myRead, conversations.lastMessageAt)),
        ),
      )
      .get();
    return row?.n ?? 0;
  }

  return {
    /** Newest conversation first; one extra row means there is a next page. */
    async listConversations(me: string, after?: InboxCursor): Promise<ConversationItem[]> {
      const [low, high] = await Promise.all([inboxSide(me, "low", after), inboxSide(me, "high", after)]);
      return [...low, ...high]
        .sort((x, y) => y.lastMessageAt - x.lastMessageAt || (x.key < y.key ? 1 : -1))
        .slice(0, DM_PAGE_SIZE + 1);
    },

    /** Messages in the conversation with `other`, newest first; one extra row means a next page. */
    async listMessages(me: string, other: string, after?: ThreadCursor): Promise<MessageItem[]> {
      const key = pairKey(me, other);
      const afterCursor = after
        ? or(
            lt(messages.createdAt, new Date(after.createdAt)),
            and(eq(messages.createdAt, new Date(after.createdAt)), lt(messages.id, after.id)),
          )
        : undefined;
      const rows = await db
        .select()
        .from(messages)
        .where(and(eq(messages.pairKey, key), afterCursor))
        .orderBy(desc(messages.createdAt), desc(messages.id))
        .limit(DM_PAGE_SIZE + 1);
      return rows.map((r) => ({
        id: r.id,
        senderId: r.senderId,
        createdAt: r.createdAt.getTime(),
        templateId: r.templateId,
        values: r.slotValues,
      }));
    },

    /** Whether `me` and `other` have talked before. */
    async conversationExists(me: string, other: string): Promise<boolean> {
      const row = await db
        .select({ k: conversations.pairKey })
        .from(conversations)
        .where(eq(conversations.pairKey, pairKey(me, other)))
        .get();
      return row !== undefined;
    },

    /** Messages `me` sent since `since` (a UTC day start): one index range read, at most the daily limit. */
    async sentSince(me: string, since: number): Promise<number> {
      const row = await db
        .select({ n: count() })
        .from(messages)
        .where(and(eq(messages.senderId, me), gte(messages.createdAt, new Date(since))))
        .get();
      return row?.n ?? 0;
    },

    /**
     * Adds a message, starting the conversation if needed: one conversation upsert and one insert,
     * as one atomic batch, and only while the sender has sent fewer than
     * {@link MAX_MESSAGES_PER_DAY} today (checked in the same statement, so simultaneous sends
     * cannot slip past it together). The sender has read their own message, so their
     * `lastReadAt` moves with it. Null if the daily limit was reached.
     */
    async send(me: string, other: string, choice: DmChoice, id: string, now: Date): Promise<MessageItem | null> {
      const key = pairKey(me, other);
      const [lowId, highId] = me < other ? [me, other] : [other, me];
      const low = side(me, other) === "low";
      const latest = {
        lastMessageAt: now,
        lastSenderId: me,
        lastTemplateId: choice.templateId,
        lastValues: choice.values,
        ...(low ? { lowLastReadAt: now } : { highLastReadAt: now }),
      };
      const at = now.getTime();
      const values = JSON.stringify(choice.values);
      const underLimit = sql`(select count(*) from ${messages} where ${messages.senderId} = ${me}
        and ${messages.createdAt} >= ${startOfUtcDay(at)}) < ${MAX_MESSAGES_PER_DAY}`;
      const conversation = db
        .insert(conversations)
        .select(
          sql`select ${key}, ${lowId}, ${highId}, ${at}, ${me}, ${choice.templateId}, ${values},
            ${low ? at : null}, ${low ? null : at} where ${underLimit}`,
        )
        .onConflictDoUpdate({ target: conversations.pairKey, set: latest });
      const message = db
        .insert(messages)
        .select(sql`select ${id}, ${key}, ${me}, ${choice.templateId}, ${values}, ${at} where changes() > 0`)
        .returning({ id: messages.id });
      const [, sent] = (await db.batch([conversation, message])) as [unknown, { id: string }[]];
      if (sent.length === 0) return null;
      return { id, senderId: me, createdAt: at, ...choice };
    },

    /** Marks the conversation read for `me`. Writes nothing when it is not unread. */
    async markRead(me: string, other: string, now: Date): Promise<void> {
      const mine = side(me, other);
      const myRead = mine === "low" ? conversations.lowLastReadAt : conversations.highLastReadAt;
      await db
        .update(conversations)
        .set(mine === "low" ? { lowLastReadAt: now } : { highLastReadAt: now })
        .where(
          and(
            eq(conversations.pairKey, pairKey(me, other)),
            ne(conversations.lastSenderId, me),
            or(isNull(myRead), lt(myRead, conversations.lastMessageAt)),
          ),
        );
    },

    /** How many conversations have something new for `me`. */
    async unreadCount(me: string): Promise<number> {
      const [low, high] = await Promise.all([unreadSide(me, "low"), unreadSide(me, "high")]);
      return low + high;
    },
  };
}
