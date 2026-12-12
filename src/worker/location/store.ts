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
     * Pays the fare and starts the trip as one atomic D1 batch, or does neither.
     *
     * The first statement takes the fare from the Life's bank balance only if it covers
     * it and the Player is not already on a trip at `departsAt`. The second records the
     * trip only if the first changed a row (`changes()`), so two simultaneous requests
     * cannot both pay or both start a trip: the loser changes nothing.
     * Returns the new balance, or null if nothing happened (the caller works out why).
     */
    async startTripPaid(
      playerId: string,
      trip: { from: Place; to: Place; departsAt: number; arrivesAt: number; fare: number },
    ): Promise<number | null> {
      const inTransit = sql`exists (select 1 from ${playerLocations}
        where ${playerLocations.playerId} = ${playerId}
        and ${playerLocations.tripFrom} is not null
        and ${playerLocations.arrivesAt} > ${trip.departsAt})`;
      // A free walk needs no money (a Player in the red can still walk) and leaves no UPI note:
      // the balance does not change, so nothing would clear it.
      const costs = trip.fare > 0;
      const charge = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} - ${trip.fare}`, ...(costs ? { txnNote: "Travel fare" } : {}) })
        .where(
          and(
            eq(lives.playerId, playerId),
            costs ? gte(lives.bankBalance, trip.fare) : undefined,
            sql`not ${inTransit}`,
          ),
        )
        .returning({ bankBalance: lives.bankBalance });
      const record = db
        .insert(playerLocations)
        .select(
          sql`select ${playerId}, ${placeKey(trip.to)}, ${placeKey(trip.from)}, ${trip.departsAt}, ${trip.arrivesAt}, ${trip.fare}
            where changes() > 0`,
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
      const [paid] = (await db.batch([charge, record])) as [{ bankBalance: number }[], unknown];
      return paid[0]?.bankBalance ?? null;
    },
  };
}
