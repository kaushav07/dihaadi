import { and, desc, eq, gt, isNull, lte, type SQL, sql } from "drizzle-orm";
import type { Needs } from "../../shared/needs";
import { skills } from "../../shared/skills";
import type { Db } from "../db";
import { lives, type StudySessionRow, studySessions } from "../db/schema";
import { type Payment, runPaid } from "../economy/payment";
import { needsWrite } from "../shop/store";

/** A sitting about to start. */
export type NewSitting = Omit<StudySessionRow, "doneAt">;

function maxLevelOf(skillId: string): number {
  return skills.find((s) => s.id === skillId)?.maxLevel ?? 10;
}

/**
 * All D1 access for studying. Starting a sitting and finishing one are each one atomic batch:
 * a course's fee is taken only if no sitting is open, and the sitting goes in only
 * `where changes() > 0`; a sitting is closed first and its level added only if it was.
 */
export function learningStore(db: Db) {
  const noneOpen = (playerId: string) =>
    sql`not exists (select 1 from ${studySessions} where ${studySessions.playerId} = ${playerId} and ${studySessions.doneAt} is null)`;

  const insert = (s: NewSitting, guard: SQL) =>
    db
      .insert(studySessions)
      .select(
        sql`select ${s.id}, ${s.playerId}, ${s.kind}, ${s.courseId}, ${s.skillId}, ${s.gain}, ${s.upTo}, ${s.fee}, ${s.startedAt.getTime()}, ${s.endsAt.getTime()}, null where ${guard}`,
      );

  return {
    /** The open sitting, if any (finished or not). */
    async open(playerId: string): Promise<StudySessionRow | null> {
      const row = await db
        .select()
        .from(studySessions)
        .where(and(eq(studySessions.playerId, playerId), isNull(studySessions.doneAt)))
        .get();
      return row ?? null;
    },

    /**
     * Walks out of a sitting before its time is up: it is dropped, nothing learned and the fee
     * kept. False if it already ended or is not open.
     */
    async cancel(playerId: string, id: string, now: number): Promise<boolean> {
      const rows = await db
        .delete(studySessions)
        .where(
          and(
            eq(studySessions.id, id),
            eq(studySessions.playerId, playerId),
            isNull(studySessions.doneAt),
            gt(studySessions.endsAt, new Date(now)),
          ),
        )
        .returning({ id: studySessions.id });
      return rows.length > 0;
    },

    /** How many times the Player finished each course. */
    async coursesDone(playerId: string): Promise<Record<string, number>> {
      const rows = await db
        .select({ courseId: studySessions.courseId, n: sql<number>`count(*)` })
        .from(studySessions)
        .where(and(eq(studySessions.playerId, playerId), sql`${studySessions.doneAt} is not null`))
        .groupBy(studySessions.courseId)
        .orderBy(desc(sql`count(*)`))
        .all();
      return Object.fromEntries(rows.flatMap((r) => (r.courseId ? [[r.courseId, r.n]] : [])));
    },

    /** The sitting insert for an economy commit: runs only if that commit saved and no sitting is open. */
    examSitting(sitting: NewSitting, guard: SQL) {
      return insert(sitting, sql`${guard} and ${noneOpen(sitting.playerId)}`);
    },

    /** The condition "no sitting is open", for an economy commit's `require`. */
    noneOpen,

    /** Pays the fee (bank or card) and opens the sitting. Returns the new balance, or null if nothing happened. */
    async enrolPaid(pay: Payment, sitting: NewSitting): Promise<number | null> {
      return runPaid(db, pay, [insert(sitting, sql`changes() > 0`)], noneOpen(sitting.playerId));
    },

    /** Opens a free sitting and spends the Energy for it; false if another sitting is open. */
    async selfStudy(sitting: NewSitting, needs: Needs, now: number): Promise<boolean> {
      const [, , opened] = (await db.batch([
        insert(sitting, noneOpen(sitting.playerId)),
        needsWrite(db, sitting.playerId, needs, now, sql`changes() > 0`),
        db.select({ id: studySessions.id }).from(studySessions).where(eq(studySessions.id, sitting.id)),
      ])) as [unknown, unknown, { id: string }[]];
      return opened.length > 0;
    },

    /**
     * Closes a sitting whose time is up and adds its level, as one batch: capped at its `upTo`
     * and the Skill's max, and never lowering a Skill that grew meanwhile. Returns the Skills
     * after, or null if it was not due or already closed.
     */
    async finish(sitting: StudySessionRow, now: number): Promise<Record<string, number> | null> {
      // An exam sitting's prep was added when it started; closing it teaches no Skill.
      if (sitting.kind === "exam") {
        const closed = await db
          .update(studySessions)
          .set({ doneAt: new Date(now) })
          .where(
            and(
              eq(studySessions.id, sitting.id),
              isNull(studySessions.doneAt),
              lte(studySessions.endsAt, new Date(now)),
            ),
          )
          .returning({ id: studySessions.id });
        if (closed.length === 0) return null;
        const row = await db
          .select({ skills: lives.skills })
          .from(lives)
          .where(eq(lives.playerId, sitting.playerId))
          .get();
        return row?.skills ?? {};
      }
      const path = `$."${sitting.skillId}"`;
      const cap = Math.min(sitting.upTo, maxLevelOf(sitting.skillId));
      const before = sql`coalesce(json_extract(${lives.skills}, ${path}), 0)`;
      const after = sql`max(${before}, min(${cap}, round(${before} + ${sitting.gain}, 2)))`;
      const [, taught] = (await db.batch([
        db
          .update(studySessions)
          .set({ doneAt: new Date(now) })
          .where(
            and(
              eq(studySessions.id, sitting.id),
              isNull(studySessions.doneAt),
              lte(studySessions.endsAt, new Date(now)),
            ),
          ),
        db
          .update(lives)
          .set({ skills: sql`json_set(${lives.skills}, ${path}, ${after})` })
          .where(and(eq(lives.playerId, sitting.playerId), sql`changes() > 0`))
          .returning({ skills: lives.skills }),
      ])) as [unknown, { skills: Record<string, number> }[]];
      return taught[0]?.skills ?? null;
    },
  };
}
