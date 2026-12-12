import { and, eq, gte, inArray, type SQL, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Needs } from "../../shared/needs";
import type { FriendAction } from "../../shared/social/friends";
import type { Loan } from "../../shared/social/loan";
import type { Db } from "../db";
import { friendLoans, friendPlans, friendships, lives } from "../db/schema";
import { needsWrite } from "../shop/store";

export type FriendshipState = {
  friendId: string;
  points: number;
  daily: Partial<Record<FriendAction, string>>;
  helpedWeek: string | null;
};

export type PlanState = { planId: string; status: "accepted" | "done" | "skipped" };

/**
 * All D1 access for Friendships, weekend plans and the loan. Anything that moves money or points
 * is one atomic batch: the first statement is guarded (the day's action not done yet, the
 * balance enough, the plan still only accepted) and the rest run only `where changes() > 0`.
 */
export function friendStore(db: Db) {
  /** Adds points to a Friendship, creating it, only while `guard` holds. */
  const addPoints = (
    playerId: string,
    friendId: string,
    points: number,
    guard: SQL,
    mark: { action?: Exclude<FriendAction, "help">; day?: string; helpedWeek?: string } = {},
  ) => {
    const daily = mark.action && mark.day ? sql`json_object(${mark.action}, ${mark.day})` : sql`'{}'`;
    const set: Record<string, SQL> = { points: sql`${friendships.points} + excluded.points` };
    if (mark.action && mark.day) set.daily = sql`json_set(${friendships.daily}, ${`$.${mark.action}`}, ${mark.day})`;
    if (mark.helpedWeek) set.helpedWeek = sql`excluded.helped_week`;
    return db
      .insert(friendships)
      .select(sql`select ${playerId}, ${friendId}, ${points}, ${daily}, ${mark.helpedWeek ?? null} where ${guard}`)
      .onConflictDoUpdate({ target: [friendships.playerId, friendships.friendId], set });
  };

  return {
    async friendships(playerId: string): Promise<FriendshipState[]> {
      const rows = await db.select().from(friendships).where(eq(friendships.playerId, playerId)).all();
      return rows.map((r) => ({ friendId: r.friendId, points: r.points, daily: r.daily, helpedWeek: r.helpedWeek }));
    },

    /**
     * Does a friend action: pays `price` (0 for a chat), adds the points, marks it done for the day
     * (help: for the week) and, for chai or a meal, sets the needs. Returns the new balance, or null
     * if it was already done or the balance was short (the caller works out which).
     */
    async act(
      playerId: string,
      friendId: string,
      action: FriendAction,
      when: { day: string; week: string },
      points: number,
      price: number,
      needs: Needs | null,
      now: number,
    ): Promise<number | null> {
      const doneAlready =
        action === "help"
          ? sql`${friendships.helpedWeek} = ${when.week}`
          : sql`json_extract(${friendships.daily}, ${`$.${action}`}) = ${when.day}`;
      const charge = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} - ${price}` })
        .where(
          and(
            eq(lives.playerId, playerId),
            gte(lives.bankBalance, price),
            sql`not exists (select 1 from ${friendships} where ${friendships.playerId} = ${playerId} and ${friendships.friendId} = ${friendId} and ${doneAlready})`,
          ),
        )
        .returning({ bankBalance: lives.bankBalance });
      const mark = action === "help" ? { helpedWeek: when.week } : { action, day: when.day };
      const gain = addPoints(playerId, friendId, points, sql`changes() > 0`, mark);
      const [paid] = (await db.batch(
        needs ? [charge, gain, needsWrite(db, playerId, needs, now, sql`changes() > 0`)] : [charge, gain],
      )) as [{ bankBalance: number }[], ...unknown[]];
      return paid[0]?.bankBalance ?? null;
    },

    /** Weekend outings kept, all time. */
    async outingsDone(playerId: string): Promise<number> {
      const rows = await db
        .select({ planId: friendPlans.planId })
        .from(friendPlans)
        .where(and(eq(friendPlans.playerId, playerId), eq(friendPlans.status, "done")))
        .all();
      return rows.length;
    },

    /**
     * A statement for another commit's batch: Friendship points up (creating the Friendship) or
     * down (never below zero), only where `guard` holds.
     */
    pointsWrite(playerId: string, friendId: string, delta: number, guard: SQL): BatchItem<"sqlite"> {
      if (delta >= 0) return addPoints(playerId, friendId, delta, guard);
      return db
        .update(friendships)
        .set({ points: sql`max(0, ${friendships.points} - ${-delta})` })
        .where(and(eq(friendships.playerId, playerId), eq(friendships.friendId, friendId), guard));
    },

    async plans(playerId: string, planIds: string[]): Promise<PlanState[]> {
      if (planIds.length === 0) return [];
      const rows = await db
        .select({ planId: friendPlans.planId, status: friendPlans.status })
        .from(friendPlans)
        .where(and(eq(friendPlans.playerId, playerId), inArray(friendPlans.planId, planIds)))
        .all();
      return rows;
    },

    /** The plans said yes to and not yet kept. */
    async acceptedPlans(playerId: string): Promise<string[]> {
      const rows = await db
        .select({ planId: friendPlans.planId })
        .from(friendPlans)
        .where(and(eq(friendPlans.playerId, playerId), eq(friendPlans.status, "accepted")));
      return rows.map((r) => r.planId);
    },

    /** Says yes to a plan. False if already accepted. */
    async acceptPlan(playerId: string, planId: string, now: number): Promise<boolean> {
      const rows = await db
        .insert(friendPlans)
        .values({ playerId, planId, status: "accepted", acceptedAt: new Date(now) })
        .onConflictDoNothing()
        .returning({ planId: friendPlans.planId });
      return rows.length > 0;
    },

    /** The condition "this plan is still only accepted", for a commit that keeps it. */
    planAccepted(playerId: string, planId: string): SQL {
      return sql`exists (select 1 from ${friendPlans} where ${friendPlans.playerId} = ${playerId} and ${friendPlans.planId} = ${planId} and ${friendPlans.status} = 'accepted')`;
    },

    /**
     * The statements that keep an outing, for an economy commit's `extra`: mark the plan done, add
     * the Friendship points and set the needs, each only if the commit's save happened (`guard`).
     */
    keepOutingWrites(
      playerId: string,
      planId: string,
      friendId: string,
      points: number,
      needs: Needs,
      now: number,
      guard: SQL,
    ): BatchItem<"sqlite">[] {
      return [
        db
          .update(friendPlans)
          .set({ status: "done", doneAt: new Date(now) })
          .where(
            and(
              eq(friendPlans.playerId, playerId),
              eq(friendPlans.planId, planId),
              eq(friendPlans.status, "accepted"),
              guard,
            ),
          ),
        addPoints(playerId, friendId, points, guard),
        needsWrite(db, playerId, needs, now, guard),
      ];
    },

    /**
     * Skips a plan: says no to one not yet answered (`from` "none") or backs out of one accepted,
     * and takes `penalty` Friendship points (never below zero), all or nothing. False if the plan
     * was no longer in the state `from` says.
     */
    async skipPlan(
      playerId: string,
      planId: string,
      friendId: string,
      from: "none" | "accepted",
      penalty: number,
      now: number,
    ): Promise<boolean> {
      const answer =
        from === "none"
          ? db
              .insert(friendPlans)
              .values({ playerId, planId, status: "skipped", acceptedAt: new Date(now) })
              .onConflictDoNothing()
              .returning({ planId: friendPlans.planId })
          : db
              .update(friendPlans)
              .set({ status: "skipped" })
              .where(
                and(
                  eq(friendPlans.playerId, playerId),
                  eq(friendPlans.planId, planId),
                  eq(friendPlans.status, "accepted"),
                ),
              )
              .returning({ planId: friendPlans.planId });
      const lose = db
        .update(friendships)
        .set({ points: sql`max(0, ${friendships.points} - ${penalty})` })
        .where(and(eq(friendships.playerId, playerId), eq(friendships.friendId, friendId), sql`changes() > 0`));
      const [answered] = (await db.batch([answer, lose])) as [{ planId: string }[], unknown];
      return answered.length > 0;
    },

    async loan(playerId: string): Promise<Loan | null> {
      const row = await db.select().from(friendLoans).where(eq(friendLoans.playerId, playerId)).get();
      return row ? { status: row.status, reminders: row.reminders, lentAt: row.lentAt.getTime() } : null;
    },

    /** Lends the money: pays it out and records the loan, or neither. New balance, or null if refused. */
    async lend(playerId: string, friendId: string, amount: number, now: number): Promise<number | null> {
      const pay = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} - ${amount}` })
        .where(
          and(
            eq(lives.playerId, playerId),
            gte(lives.bankBalance, amount),
            sql`not exists (select 1 from ${friendLoans} where ${friendLoans.playerId} = ${playerId})`,
          ),
        )
        .returning({ bankBalance: lives.bankBalance });
      const record = db
        .insert(friendLoans)
        .select(sql`select ${playerId}, ${friendId}, ${amount}, 'lent', 0, ${now}, null where changes() > 0`);
      const [paid] = (await db.batch([pay, record])) as [{ bankBalance: number }[], unknown];
      return paid[0]?.bankBalance ?? null;
    },

    /** Says no to the loan. False if there already was one. */
    async decline(playerId: string, friendId: string, now: number): Promise<boolean> {
      const rows = await db
        .insert(friendLoans)
        .values({ playerId, friendId, amount: 0, status: "declined", lentAt: new Date(now) })
        .onConflictDoNothing()
        .returning({ playerId: friendLoans.playerId });
      return rows.length > 0;
    },

    /** One more reminder, and an excuse. False if someone else's reminder got there first. */
    async remind(playerId: string, seen: number): Promise<boolean> {
      const rows = await db
        .update(friendLoans)
        .set({ reminders: seen + 1 })
        .where(and(eq(friendLoans.playerId, playerId), eq(friendLoans.status, "lent"), eq(friendLoans.reminders, seen)))
        .returning({ playerId: friendLoans.playerId });
      return rows.length > 0;
    },

    /** The money comes back with the last reminder: marks it returned and credits it, or neither. */
    async repay(playerId: string, seen: number, now: number): Promise<number | null> {
      const close = db
        .update(friendLoans)
        .set({ status: "returned", reminders: seen + 1, returnedAt: new Date(now) })
        .where(and(eq(friendLoans.playerId, playerId), eq(friendLoans.status, "lent"), eq(friendLoans.reminders, seen)))
        .returning({ amount: friendLoans.amount });
      const credit = db
        .update(lives)
        .set({
          bankBalance: sql`${lives.bankBalance} + (select ${friendLoans.amount} from ${friendLoans} where ${friendLoans.playerId} = ${playerId})`,
        })
        .where(and(eq(lives.playerId, playerId), sql`changes() > 0`))
        .returning({ bankBalance: lives.bankBalance });
      const [, paid] = (await db.batch([close, credit])) as [unknown, { bankBalance: number }[]];
      return paid[0]?.bankBalance ?? null;
    },
  };
}
