import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { CANCEL_PENALTY } from "../../shared/gig-rating";
import type { ActiveGig, GigApp, GigOffer } from "../../shared/gigs";
import type { VehicleModel, VehicleState } from "../../shared/vehicle";
import type { Db } from "../db";
import { type GigPartnerRow, gigPartners, lives, vehicles } from "../db/schema";

/** All D1 access for gig partners: one row per Life. */
export function gigStore(db: Db) {
  const gigIs = (id: string, status: ActiveGig["status"]) =>
    and(
      sql`json_extract(${gigPartners.gig}, '$.id') = ${id}`,
      sql`json_extract(${gigPartners.gig}, '$.status') = ${status}`,
    );

  return {
    async get(playerId: string): Promise<GigPartnerRow | null> {
      return (await db.select().from(gigPartners).where(eq(gigPartners.playerId, playerId)).get()) ?? null;
    },

    /** The Player's own vehicles, as far as gigs care: which model, and whether the crane has it. */
    async vehicles(playerId: string): Promise<Pick<VehicleState, "id" | "model" | "impoundedAt">[]> {
      const rows = await db
        .select({ id: vehicles.id, model: vehicles.model, impoundedAt: vehicles.impoundedAt })
        .from(vehicles)
        .where(eq(vehicles.playerId, playerId))
        .all();
      return rows.map((r) => ({
        id: r.id,
        model: r.model as VehicleModel,
        impoundedAt: r.impoundedAt ? r.impoundedAt.getTime() : null,
      }));
    },

    /**
     * Pays the day's rent on a ride-gig vehicle as one atomic batch: the bank is charged only if it
     * covers `fee` and today's rent on this kind of vehicle is not paid yet; the day and vehicle are
     * written only if the charge went through (`changes()`). Returns the new balance, or null if
     * nothing happened.
     */
    async payRental(playerId: string, fee: number, day: string, vehicle: string): Promise<number | null> {
      await db.insert(gigPartners).values({ playerId }).onConflictDoNothing();
      const notYet = sql`not exists (select 1 from ${gigPartners}
        where ${gigPartners.playerId} = ${playerId} and ${gigPartners.rentalDay} = ${day}
        and ${gigPartners.rentalVehicle} = ${vehicle})`;
      const charge = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} - ${fee}`, txnNote: "Gig vehicle rent (1 day)" })
        .where(and(eq(lives.playerId, playerId), gte(lives.bankBalance, fee), notYet))
        .returning({ bankBalance: lives.bankBalance });
      const record = db
        .update(gigPartners)
        .set({ rentalDay: day, rentalVehicle: vehicle })
        .where(and(eq(gigPartners.playerId, playerId), sql`changes() > 0`));
      const [paid] = (await db.batch([charge, record])) as [{ bankBalance: number }[], unknown];
      return paid[0]?.bankBalance ?? null;
    },

    /**
     * Drops the accepted gig and takes {@link CANCEL_PENALTY} off the rating in the same statement
     * (see shared/gig-rating `cancelStars`). Returns the new rating, or null if that gig is not on any more.
     */
    async cancel(playerId: string, gigId: string): Promise<number | null> {
      const rows = await db
        .update(gigPartners)
        .set({ gig: null, offer: null, stars: sql`max(100, ${gigPartners.stars} - ${CANCEL_PENALTY})` })
        .where(and(eq(gigPartners.playerId, playerId), sql`json_extract(${gigPartners.gig}, '$.id') = ${gigId}`))
        .returning({ stars: gigPartners.stars });
      return rows[0]?.stars ?? null;
    },

    /** Online on `app` with `offer` on screen (null when there is no order around). */
    async goOnline(playerId: string, app: GigApp, offer: GigOffer | null, offers: number): Promise<void> {
      await db
        .insert(gigPartners)
        .values({ playerId, onlineApp: app, offer, offers })
        .onConflictDoUpdate({ target: gigPartners.playerId, set: { onlineApp: app, offer, offers } });
    },

    async goOffline(playerId: string): Promise<void> {
      await db
        .update(gigPartners)
        .set({ onlineApp: null, offer: null })
        .where(and(eq(gigPartners.playerId, playerId), isNull(gigPartners.gig)));
    },

    /** Takes the offer on screen; false if it is not on screen any more or a gig is already on. */
    async accept(playerId: string, gig: ActiveGig): Promise<boolean> {
      const rows = await db
        .update(gigPartners)
        .set({ gig, offer: null })
        .where(
          and(
            eq(gigPartners.playerId, playerId),
            isNull(gigPartners.gig),
            sql`json_extract(${gigPartners.offer}, '$.id') = ${gig.id}`,
          ),
        )
        .returning({ id: gigPartners.playerId });
      return rows.length > 0;
    },

    /** Picked up: on to the drop. */
    async pickedUp(playerId: string, gigId: string): Promise<boolean> {
      const rows = await db
        .update(gigPartners)
        .set({ gig: sql`json_set(${gigPartners.gig}, '$.status', 'to_drop')` })
        .where(and(eq(gigPartners.playerId, playerId), gigIs(gigId, "to_pickup")))
        .returning({ id: gigPartners.playerId });
      return rows.length > 0;
    },

    /**
     * Finishes the gig and pays for it as one atomic batch: the gig is closed first (only if it is
     * still this gig, on its way to the drop), and the money goes in only `where changes() > 0`,
     * so a gig can never be paid twice. Returns the new balance, or null if nothing happened.
     */
    async deliverPaid(
      playerId: string,
      gigId: string,
      pay: { total: number; rating: number },
      next: { offer: GigOffer | null; offers: number; stars: number; dayKey: string; dayOrders: number },
    ): Promise<number | null> {
      const close = db
        .update(gigPartners)
        .set({
          gig: null,
          offer: next.offer,
          offers: next.offers,
          completed: sql`${gigPartners.completed} + 1`,
          earned: sql`${gigPartners.earned} + ${pay.total}`,
          ratingSum: sql`${gigPartners.ratingSum} + ${pay.rating}`,
          ratingCount: sql`${gigPartners.ratingCount} + 1`,
          stars: next.stars,
          dayKey: next.dayKey,
          dayOrders: next.dayOrders,
        })
        .where(and(eq(gigPartners.playerId, playerId), gigIs(gigId, "to_drop")));
      const credit = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} + ${pay.total}`, txnNote: "Gig payout" })
        .where(and(eq(lives.playerId, playerId), sql`changes() > 0`))
        .returning({ bankBalance: lives.bankBalance });
      const [, paid] = (await db.batch([close, credit])) as [unknown, { bankBalance: number }[]];
      return paid[0]?.bankBalance ?? null;
    },
  };
}
