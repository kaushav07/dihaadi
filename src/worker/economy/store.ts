import { and, desc, eq, gte, inArray, lt, lte, type SQL, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { moodAt } from "../../shared/economy/family";
import { type EconomyState, type Move, newEconomy, normalizeEconomy } from "../../shared/economy/state";
import type { Db } from "../db";
import { runBatch } from "../db/batch";
import {
  attendanceMonths,
  type JobRow,
  jobHistory,
  jobs,
  lives,
  payslips,
  playerEconomy,
  playerLocations,
  type UpiTxnRow,
  upiTxns,
  workCompletions,
} from "../db/schema";

export type Loaded = { state: EconomyState; rev: string };
/** The condition "this commit's save happened", for statements batched with it. */
export type Guard = SQL;
/** Extra statements for a commit, made with its guard. */
export type Extra = (guard: Guard) => BatchItem<"sqlite">[];

/**
 * All D1 access for the economy. Every change is one batch: the document is saved only if it is
 * still at the revision that was read (and, when money leaves, only if the balance covers it);
 * every other statement in the batch runs only if that save happened, checked by the new
 * revision, so a lost race changes nothing at all.
 */
export function economyStore(db: Db) {
  const saved = (playerId: string, rev: string): Guard =>
    sql`exists (select 1 from ${playerEconomy} where ${playerEconomy.playerId} = ${playerId} and ${playerEconomy.rev} = ${rev})`;

  return {
    /** The document, made on first use. */
    async load(playerId: string, fresh: () => EconomyState = newEconomy): Promise<Loaded> {
      const row = await db.select().from(playerEconomy).where(eq(playerEconomy.playerId, playerId)).get();
      if (row) return { state: normalizeEconomy(row.state), rev: row.rev };
      const state = fresh();
      const rev = crypto.randomUUID();
      await db.insert(playerEconomy).values({ playerId, state, rev }).onConflictDoNothing();
      const again = await db.select().from(playerEconomy).where(eq(playerEconomy.playerId, playerId)).get();
      return again ? { state: normalizeEconomy(again.state), rev: again.rev } : { state, rev };
    },

    async balance(playerId: string): Promise<number | null> {
      const row = await db.select({ b: lives.bankBalance }).from(lives).where(eq(lives.playerId, playerId)).get();
      return row?.b ?? null;
    },

    /**
     * Saves `state` over revision `rev` and applies `moves` to the balance, plus any `extra`
     * statements made with the guard it hands them. `need`: the balance must be at least this.
     * `require`: a further condition the save needs (another table's row still in the right state).
     * Returns the new balance, or null if the save lost a race, the balance fell short or `require`
     * did not hold.
     */
    async commit(
      playerId: string,
      rev: string,
      state: EconomyState,
      moves: readonly Move[],
      opts: { need?: number; extra?: Extra; require?: SQL } = {},
    ): Promise<number | null> {
      const next = crypto.randomUUID();
      const need = opts.need ?? 0;
      const save = db
        .update(playerEconomy)
        .set({ state, rev: next })
        .where(
          and(
            eq(playerEconomy.playerId, playerId),
            eq(playerEconomy.rev, rev),
            need > 0
              ? sql`(select ${lives.bankBalance} from ${lives} where ${lives.playerId} = ${playerId}) >= ${need}`
              : undefined,
            opts.require,
          ),
        );
      const guard = saved(playerId, next);
      const writes: BatchItem<"sqlite">[] = [save];
      for (const m of moves) {
        writes.push(
          db
            .update(lives)
            .set({ bankBalance: sql`${lives.bankBalance} + ${m.amount}`, txnNote: m.note })
            .where(and(eq(lives.playerId, playerId), guard)),
        );
      }
      writes.push(...(opts.extra?.(guard) ?? []));
      await runBatch(db, writes);
      const after = await db
        .select({ rev: playerEconomy.rev })
        .from(playerEconomy)
        .where(eq(playerEconomy.playerId, playerId))
        .get();
      if (after?.rev !== next) return null;
      return this.balance(playerId);
    },

    /**
     * Statements for `extra`: change the Job, end it, start one, move home. Inserts are
     * `insert … select` builders, not `db.run(sql…)`: D1 cannot batch a raw run.
     */
    updateJob(playerId: string, guard: Guard, set: Partial<Pick<JobRow, "ctc" | "level" | "title">>) {
      return db
        .update(jobs)
        .set(set)
        .where(and(eq(jobs.playerId, playerId), guard));
    },
    endJob(playerId: string, guard: Guard, job: JobRow, endedAt: Date): BatchItem<"sqlite">[] {
      return [
        db.insert(jobHistory).select(
          db
            .select({
              id: sql`null`.as("id"),
              playerId: lives.playerId,
              companyId: sql`${job.companyId}`.as("company_id"),
              roleId: sql`${job.roleId}`.as("role_id"),
              level: sql`${job.level}`.as("level"),
              startedAt: sql`${job.startedAt.getTime()}`.as("started_at"),
              endedAt: sql`${endedAt.getTime()}`.as("ended_at"),
            })
            .from(lives)
            .where(and(eq(lives.playerId, playerId), guard)),
        ),
        db.delete(jobs).where(and(eq(jobs.playerId, playerId), eq(jobs.startedAt, job.startedAt), guard)),
      ];
    },
    startJob(guard: Guard, job: JobRow): BatchItem<"sqlite"> {
      return db
        .insert(jobs)
        .select(
          db
            .select({
              playerId: lives.playerId,
              companyId: sql`${job.companyId}`.as("company_id"),
              roleId: sql`${job.roleId}`.as("role_id"),
              level: sql`${job.level}`.as("level"),
              title: sql`${job.title}`.as("title"),
              ctc: sql`${job.ctc}`.as("ctc"),
              workSchedule: sql`${JSON.stringify(job.workSchedule)}`.as("work_schedule"),
              startedAt: sql`${job.startedAt.getTime()}`.as("started_at"),
              startedGameDate: sql`${job.startedGameDate}`.as("started_game_date"),
            })
            .from(lives)
            .where(and(eq(lives.playerId, job.playerId), guard)),
        )
        .onConflictDoNothing();
    },
    /**
     * Away off the NCR Map (LBSNAA, Mussoorie) until `back`: a free trip from where the Player
     * stands to Home, so every way of travelling sees them in transit until then.
     */
    offMap(playerId: string, guard: Guard, from: string, departsAt: number, back: number): BatchItem<"sqlite"> {
      return db
        .insert(playerLocations)
        .select(
          db
            .select({
              playerId: lives.playerId,
              place: sql`'home'`.as("place"),
              tripFrom: sql`${from}`.as("trip_from"),
              departsAt: sql`${departsAt}`.as("departs_at"),
              arrivesAt: sql`${back}`.as("arrives_at"),
              fare: sql`0`.as("fare"),
            })
            .from(lives)
            .where(and(eq(lives.playerId, playerId), guard)),
        )
        .onConflictDoUpdate({
          target: playerLocations.playerId,
          set: {
            place: sql`excluded.place`,
            tripFrom: sql`excluded.trip_from`,
            departsAt: sql`excluded.departs_at`,
            arrivesAt: sql`excluded.arrives_at`,
            fare: sql`excluded.fare`,
          },
        });
    },
    moveHome(playerId: string, guard: Guard, place: { cityId: string; areaId: string }) {
      return db
        .update(lives)
        .set(place)
        .where(and(eq(lives.playerId, playerId), guard));
    },

    /** Whether pay day has already settled `month` for the Player. */
    async paidMonth(playerId: string, month: string): Promise<boolean> {
      const row = await db
        .select({ month: payslips.month })
        .from(payslips)
        .where(and(eq(payslips.playerId, playerId), eq(payslips.month, month)))
        .get();
      return row !== undefined;
    },

    /**
     * Credits the old Job's final settlement, only `where guard` and unless pay day has already
     * settled that month (then the old Job paid it in full, and nothing more is owed).
     */
    settle(playerId: string, guard: Guard, month: string, amount: number, note: string): BatchItem<"sqlite"> {
      return db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} + ${amount}`, txnNote: note })
        .where(
          and(
            eq(lives.playerId, playerId),
            guard,
            sql`not exists (select 1 from ${payslips} where ${payslips.playerId} = ${playerId} and ${payslips.month} = ${month})`,
          ),
        );
    },

    /**
     * A card spend's line in the UPI history, written only `where guard`: the amount the card was
     * charged, flagged `card`, with the bank balance as it stands (a card spend does not move it).
     */
    cardTxn(playerId: string, guard: Guard, amount: number, note: string, at: number): BatchItem<"sqlite"> {
      return db.insert(upiTxns).select(
        db
          .select({
            id: sql`null`.as("id"),
            playerId: lives.playerId,
            amount: sql`${-amount}`.as("amount"),
            balanceAfter: lives.bankBalance,
            note: sql`${note}`.as("note"),
            at: sql`${at}`.as("at"),
            card: sql`1`.as("card"),
          })
          .from(lives)
          .where(and(eq(lives.playerId, playerId), guard)),
      );
    },

    /** The Player's mood now (resting mood when there is no document yet); reads, never creates. */
    async mood(playerId: string, now: number): Promise<number> {
      const row = await db
        .select({ state: playerEconomy.state })
        .from(playerEconomy)
        .where(eq(playerEconomy.playerId, playerId))
        .get();
      return moodAt(row ? normalizeEconomy(row.state).mood : null, now);
    },

    async job(playerId: string): Promise<JobRow | null> {
      return (await db.select().from(jobs).where(eq(jobs.playerId, playerId)).get()) ?? null;
    },

    /** Attendance and Work Item quality for an appraisal year (game months, inclusive). */
    async review(playerId: string, from: string, to: string) {
      const [att, work] = await Promise.all([
        db
          .select()
          .from(attendanceMonths)
          .where(
            and(
              eq(attendanceMonths.playerId, playerId),
              gte(attendanceMonths.month, from),
              lte(attendanceMonths.month, to),
            ),
          ),
        db
          .select({ quality: workCompletions.quality })
          .from(workCompletions)
          .where(
            and(
              eq(workCompletions.playerId, playerId),
              gte(workCompletions.gameMonth, from),
              lte(workCompletions.gameMonth, to),
            ),
          ),
      ]);
      const paidDays = att.reduce((n, m) => n + m.present + m.casual + m.sick + m.earned, 0);
      const unpaidDays = att.reduce((n, m) => n + m.unpaid, 0);
      return { paidDays, unpaidDays, qualities: work.map((w) => w.quality), goodwill: 0 };
    },

    async txns(playerId: string, before: number | null, limit = 30): Promise<UpiTxnRow[]> {
      return db
        .select()
        .from(upiTxns)
        .where(and(eq(upiTxns.playerId, playerId), before === null ? undefined : lt(upiTxns.id, before)))
        .orderBy(desc(upiTxns.id))
        .limit(limit);
    },

    /** Leases by Player, for the check-in's rent (the single room is not charged under a lease). */
    async leaseStarts(playerIds: string[]): Promise<Map<string, string>> {
      if (playerIds.length === 0) return new Map();
      const rows = await db.select().from(playerEconomy).where(inArray(playerEconomy.playerId, playerIds));
      return new Map(
        rows.flatMap((r) => (r.state.lease ? [[r.playerId, r.state.lease.startMonth] as [string, string]] : [])),
      );
    },
  };
}

export type EconomyStore = ReturnType<typeof economyStore>;
