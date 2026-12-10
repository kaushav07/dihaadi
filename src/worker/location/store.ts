import { and, eq, gte, sql } from "drizzle-orm";
import { HOME, hasArrived, type LocationView, type Place, placeFromKey, placeKey } from "../../shared/travel";
import type { Db } from "../db";
import { lives, playerLocations } from "../db/schema";

/** All D1 access for where Players are on the NCR Map. */
export function locationStore(db: Db) {
  return {
    /** Where the Player is at `now`: Home if they never left, and no trip once it has arrived. */
    async get(playerId: string, now: number): Promise<LocationView> {
      const row = await db.select().from(playerLocations).where(eq(playerLocations.playerId, playerId)).get();
      const place = (row && placeFromKey(row.place)) ?? HOME;
      const from = row?.tripFrom ? placeFromKey(row.tripFrom) : null;
      if (!row || !from || !row.departsAt || !row.arrivesAt) return { place, trip: null, now };
      const trip = {
        from,
        to: place,
        departsAt: row.departsAt.getTime(),
        arrivesAt: row.arrivesAt.getTime(),
        fare: row.fare ?? 0,
      };
      return { place, trip: hasArrived(trip, now) ? null : trip, now };
    },

    /**
     * Takes the fare from the Life's bank balance if it covers it.
     * Returns the new balance, or null if the Player cannot pay.
     */
    async payFare(playerId: string, fare: number): Promise<number | null> {
      const rows = await db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} - ${fare}` })
        .where(and(eq(lives.playerId, playerId), gte(lives.bankBalance, fare)))
        .returning({ bankBalance: lives.bankBalance });
      return rows[0]?.bankBalance ?? null;
    },

    /** Records a trip; the Player is at `to` once `arrivesAt` has passed. */
    async startTrip(
      playerId: string,
      trip: { from: Place; to: Place; departsAt: number; arrivesAt: number; fare: number },
    ): Promise<void> {
      const values = {
        place: placeKey(trip.to),
        tripFrom: placeKey(trip.from),
        departsAt: new Date(trip.departsAt),
        arrivesAt: new Date(trip.arrivesAt),
        fare: trip.fare,
      };
      await db
        .insert(playerLocations)
        .values({ playerId, ...values })
        .onConflictDoUpdate({ target: playerLocations.playerId, set: values });
    },
  };
}
