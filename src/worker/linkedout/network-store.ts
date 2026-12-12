import { type AnyColumn, and, count, desc, eq, lt, or, sql } from "drizzle-orm";
import { isScriptedPlayerId } from "../../shared/scripted-characters";
import type { Db } from "../db";
import { connections, follows, players } from "../db/schema";

export const NETWORK_PAGE_SIZE = 20;
/** Most requests a Player can have waiting for an answer at once. */
export const MAX_PENDING_OUTGOING = 50;

/** The unique key of a pair of Players: the same whichever of them asked. */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export type ConnectionState = "none" | "pending_out" | "pending_in" | "connected";
export type NetworkItem = { id: string; name: string; avatarUrl: string | null; createdAt: number; key: string };
/** Where a list continues: the last item's time and pair key (newest first). */
export type NetworkCursor = { createdAt: number; key: string };

export type SendResult =
  | "sent"
  | "accepted"
  | "already_connected"
  | "already_requested"
  | "request_from_them"
  | "too_many_pending";

/** All D1 access for connections and follows. */
export function networkStore(db: Db) {
  const person = { id: players.id, name: players.name, avatarUrl: players.avatarUrl };

  /** One side of a list: rows where `me` is in `mine` and the other Player is in `theirs`. */
  async function side(
    mine: AnyColumn,
    theirs: AnyColumn,
    me: string,
    status: "pending" | "accepted",
    after: NetworkCursor | undefined,
  ): Promise<NetworkItem[]> {
    const afterCursor = after
      ? or(
          lt(connections.createdAt, new Date(after.createdAt)),
          and(eq(connections.createdAt, new Date(after.createdAt)), lt(connections.pairKey, after.key)),
        )
      : undefined;
    const rows = await db
      .select({ ...person, createdAt: connections.createdAt, key: connections.pairKey })
      .from(connections)
      .innerJoin(players, eq(players.id, theirs))
      .where(and(eq(mine, me), eq(connections.status, status), afterCursor))
      .orderBy(desc(connections.createdAt), desc(connections.pairKey))
      .limit(NETWORK_PAGE_SIZE + 1);
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.getTime() }));
  }

  async function state(me: string, other: string): Promise<ConnectionState> {
    const row = await db
      .select({ requesterId: connections.requesterId, status: connections.status })
      .from(connections)
      .where(eq(connections.pairKey, pairKey(me, other)))
      .get();
    if (!row) return "none";
    if (row.status === "accepted") return "connected";
    return row.requesterId === me ? "pending_out" : "pending_in";
  }

  /**
   * Records a pending request from `me` to `other`, if `me` has fewer than MAX_PENDING_OUTGOING
   * waiting. The count and the insert are one statement (INSERT … SELECT … WHERE count < cap), so
   * simultaneous requests cannot all pass the cap; the primary key refuses a race with a request
   * from either side. False when nothing was inserted.
   */
  async function request(me: string, other: string, now: Date): Promise<boolean> {
    const pending = sql`(select count(*) from ${connections}
      where ${connections.requesterId} = ${me} and ${connections.status} = 'pending')`;
    const inserted = await db
      .insert(connections)
      .select(
        sql`select ${pairKey(me, other)}, ${me}, ${other}, 'pending', ${now.getTime()}, null
          where ${pending} < ${MAX_PENDING_OUTGOING}`,
      )
      .onConflictDoNothing()
      .returning({ k: connections.pairKey });
    return inserted.length > 0;
  }

  return {
    async playerExists(id: string): Promise<boolean> {
      const row = await db.select({ id: players.id }).from(players).where(eq(players.id, id)).get();
      return row !== undefined;
    },

    /** How `me` stands with `other`: one primary-key read. */
    connectionState: state,

    async isFollowing(me: string, other: string): Promise<boolean> {
      const row = await db
        .select({ f: follows.followerId })
        .from(follows)
        .where(and(eq(follows.followerId, me), eq(follows.followeeId, other)))
        .get();
      return row !== undefined;
    },

    /**
     * Counts read the covering indexes, so each costs one row read per connection or follower.
     * No stored counters: a counter is an extra written row on every change (writes are the
     * scarcest budget, reads have 50x the room), and a Player's network stays small.
     */
    async counts(playerId: string): Promise<{ connections: number; followers: number }> {
      const accepted = (col: AnyColumn) =>
        db
          .select({ n: count() })
          .from(connections)
          .where(and(eq(col, playerId), eq(connections.status, "accepted")))
          .get();
      const [asRequester, asAddressee, followers] = await Promise.all([
        accepted(connections.requesterId),
        accepted(connections.addresseeId),
        db.select({ n: count() }).from(follows).where(eq(follows.followeeId, playerId)).get(),
      ]);
      return {
        connections: (asRequester?.n ?? 0) + (asAddressee?.n ?? 0),
        followers: followers?.n ?? 0,
      };
    },

    async send(me: string, other: string, now: Date): Promise<SendResult> {
      const current = await state(me, other);
      if (current === "connected") return "already_connected";
      if (current === "pending_out") return "already_requested";
      if (current === "pending_in") return "request_from_them";
      // A Scripted Character always says yes, and straight away: the answer is worked out here
      // when the request is made, so there is no pending row to answer later (and no write
      // beyond the one the request needs anyway).
      if (isScriptedPlayerId(other)) {
        const inserted = await db
          .insert(connections)
          .values({
            pairKey: pairKey(me, other),
            requesterId: me,
            addresseeId: other,
            status: "accepted",
            createdAt: now,
            respondedAt: now,
          })
          .onConflictDoNothing()
          .returning({ k: connections.pairKey });
        return inserted.length > 0 ? "accepted" : "already_connected";
      }
      if (await request(me, other, now)) return "sent";
      const after = await state(me, other);
      if (after === "pending_out") return "already_requested";
      if (after === "pending_in") return "request_from_them";
      if (after === "connected") return "already_connected";
      return "too_many_pending";
    },

    request,

    /** Accepts a request `other` sent to `me`. False when there is none. */
    async accept(me: string, other: string, now: Date): Promise<boolean> {
      const rows = await db
        .update(connections)
        .set({ status: "accepted", respondedAt: now })
        .where(
          and(
            eq(connections.pairKey, pairKey(me, other)),
            eq(connections.status, "pending"),
            eq(connections.addresseeId, me),
          ),
        )
        .returning({ k: connections.pairKey });
      return rows.length > 0;
    },

    /** Declines a request `other` sent to `me`. False when there is none. */
    async decline(me: string, other: string): Promise<boolean> {
      const rows = await db
        .delete(connections)
        .where(
          and(
            eq(connections.pairKey, pairKey(me, other)),
            eq(connections.status, "pending"),
            eq(connections.addresseeId, me),
          ),
        )
        .returning({ k: connections.pairKey });
      return rows.length > 0;
    },

    /** Withdraws a request `me` sent to `other`. False when there is none. */
    async withdraw(me: string, other: string): Promise<boolean> {
      const rows = await db
        .delete(connections)
        .where(
          and(
            eq(connections.pairKey, pairKey(me, other)),
            eq(connections.status, "pending"),
            eq(connections.requesterId, me),
          ),
        )
        .returning({ k: connections.pairKey });
      return rows.length > 0;
    },

    /** Ends an accepted connection. False when the two are not connected. */
    async remove(me: string, other: string): Promise<boolean> {
      const rows = await db
        .delete(connections)
        .where(and(eq(connections.pairKey, pairKey(me, other)), eq(connections.status, "accepted")))
        .returning({ k: connections.pairKey });
      return rows.length > 0;
    },

    /** Idempotent. */
    async follow(me: string, other: string, now: Date): Promise<void> {
      await db.insert(follows).values({ followerId: me, followeeId: other, createdAt: now }).onConflictDoNothing();
    },

    async unfollow(me: string, other: string): Promise<void> {
      await db.delete(follows).where(and(eq(follows.followerId, me), eq(follows.followeeId, other)));
    },

    /** Newest first; one extra row means there is a next page. */
    async listConnections(me: string, after?: NetworkCursor): Promise<NetworkItem[]> {
      const [a, b] = await Promise.all([
        side(connections.requesterId, connections.addresseeId, me, "accepted", after),
        side(connections.addresseeId, connections.requesterId, me, "accepted", after),
      ]);
      return [...a, ...b]
        .sort((x, y) => y.createdAt - x.createdAt || (x.key < y.key ? 1 : -1))
        .slice(0, NETWORK_PAGE_SIZE + 1);
    },

    listIncoming(me: string, after?: NetworkCursor): Promise<NetworkItem[]> {
      return side(connections.addresseeId, connections.requesterId, me, "pending", after);
    },

    listOutgoing(me: string, after?: NetworkCursor): Promise<NetworkItem[]> {
      return side(connections.requesterId, connections.addresseeId, me, "pending", after);
    },
  };
}
