import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { Needs } from "../../shared/needs";
import type { Db } from "../db";
import { type CinemaTicketRow, cinemaTickets, lives } from "../db/schema";
import { type Payment, runPaid } from "../economy/payment";
import { needsWrite } from "../shop/store";

export type NewTicket = { id: string; mallId: string; showId: string; seat: string; price: number; boughtAt: number };

/**
 * All D1 access for cinema tickets. Buying is one batch: the payment, guarded on the balance or card,
 * then the ticket only `where changes() > 0`. The seat's unique index makes a seat someone else
 * just bought fail the whole batch, so the charge rolls back with it.
 */
/** How many of a Player's tickets at one mall a visit reads: well over a day's bookable shows. */
export const TICKETS_LIMIT = 40;

export function cinemaStore(db: Db) {
  return {
    /** Seats Players already hold for these shows at a mall. */
    async taken(mallId: string, showIds: string[]): Promise<{ showId: string; seat: string }[]> {
      if (showIds.length === 0) return [];
      return db
        .select({ showId: cinemaTickets.showId, seat: cinemaTickets.seat })
        .from(cinemaTickets)
        .where(and(eq(cinemaTickets.mallId, mallId), inArray(cinemaTickets.showId, showIds)))
        .all();
    },

    /**
     * A Player's newest tickets at a mall (at most {@link TICKETS_LIMIT}), oldest first. Old
     * tickets pile up forever; reading every one on each visit would grow without bound.
     */
    async mine(playerId: string, mallId: string): Promise<CinemaTicketRow[]> {
      const rows = await db
        .select()
        .from(cinemaTickets)
        .where(and(eq(cinemaTickets.playerId, playerId), eq(cinemaTickets.mallId, mallId)))
        .orderBy(desc(cinemaTickets.boughtAt), desc(cinemaTickets.id))
        .limit(TICKETS_LIMIT)
        .all();
      return rows.reverse();
    },

    async ticket(playerId: string, id: string): Promise<CinemaTicketRow | null> {
      const row = await db
        .select()
        .from(cinemaTickets)
        .where(and(eq(cinemaTickets.id, id), eq(cinemaTickets.playerId, playerId)))
        .get();
      return row ?? null;
    },

    /**
     * Pays (bank or card) and takes the seat. Returns the new balance, null if the balance was short, or
     * "taken" if the seat went to someone else first (nothing is charged then).
     */
    async buy(playerId: string, t: NewTicket, pay: Payment): Promise<number | null | "taken"> {
      try {
        return await runPaid(db, pay, [
          db
            .insert(cinemaTickets)
            .select(
              sql`select ${t.id}, ${playerId}, ${t.mallId}, ${t.showId}, ${t.seat}, ${t.price}, ${t.boughtAt}, null where changes() > 0`,
            ),
        ]);
      } catch (e) {
        if (String(e).includes("UNIQUE") || String((e as { cause?: unknown }).cause).includes("UNIQUE")) return "taken";
        throw e;
      }
    },

    /** Marks a ticket watched and sets the needs, once; false if it was already watched. */
    async watch(playerId: string, ticketId: string, needs: Needs, now: number): Promise<boolean> {
      const [done] = (await db.batch([
        db
          .update(cinemaTickets)
          .set({ watchedAt: new Date(now) })
          .where(
            and(eq(cinemaTickets.id, ticketId), eq(cinemaTickets.playerId, playerId), isNull(cinemaTickets.watchedAt)),
          )
          .returning({ id: cinemaTickets.id }),
        needsWrite(db, playerId, needs, now, sql`changes() > 0`),
      ])) as [{ id: string }[], unknown];
      return done.length > 0;
    },
  };
}
