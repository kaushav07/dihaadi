import { and, asc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { Needs } from "../../shared/needs";
import type { Db } from "../db";
import { type CinemaTicketRow, cinemaTickets, lives, playerNeeds } from "../db/schema";

export type NewTicket = { id: string; mallId: string; showId: string; seat: string; price: number; boughtAt: number };

/**
 * All D1 access for cinema tickets. Buying is one batch: the charge, guarded on the balance,
 * then the ticket only `where changes() > 0`. The seat's unique index makes a seat someone else
 * just bought fail the whole batch, so the charge rolls back with it.
 */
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

    /** A Player's tickets at a mall, oldest show first. */
    async mine(playerId: string, mallId: string): Promise<CinemaTicketRow[]> {
      return db
        .select()
        .from(cinemaTickets)
        .where(and(eq(cinemaTickets.playerId, playerId), eq(cinemaTickets.mallId, mallId)))
        .orderBy(asc(cinemaTickets.boughtAt))
        .all();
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
     * Pays and takes the seat. Returns the new balance, null if the balance was short, or
     * "taken" if the seat went to someone else first (nothing is charged then).
     */
    async buy(playerId: string, t: NewTicket): Promise<number | null | "taken"> {
      try {
        const [paid] = (await db.batch([
          db
            .update(lives)
            .set({ bankBalance: sql`${lives.bankBalance} - ${t.price}` })
            .where(and(eq(lives.playerId, playerId), gte(lives.bankBalance, t.price)))
            .returning({ bankBalance: lives.bankBalance }),
          db
            .insert(cinemaTickets)
            .select(
              sql`select ${t.id}, ${playerId}, ${t.mallId}, ${t.showId}, ${t.seat}, ${t.price}, ${t.boughtAt}, null where changes() > 0`,
            ),
        ])) as [{ bankBalance: number }[], unknown];
        return paid[0]?.bankBalance ?? null;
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
        db
          .insert(playerNeeds)
          .select(sql`select ${playerId}, ${needs.bhookh}, ${needs.energy}, ${now} where changes() > 0`)
          .onConflictDoUpdate({
            target: playerNeeds.playerId,
            set: {
              bhookh: sql`excluded.bhookh`,
              energy: sql`excluded.energy`,
              updatedAt: sql`excluded.updated_at`,
            },
          }),
      ])) as [{ id: string }[], unknown];
      return done.length > 0;
    },
  };
}
