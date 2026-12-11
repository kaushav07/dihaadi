import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { type Place, placeKey } from "../../shared/travel";
import type { Challan, Offence, VehicleModel, VehicleState } from "../../shared/vehicle";
import type { Db } from "../db";
import { challans, lives, playerLocations, vehicles } from "../db/schema";

/** Challans shown on the phone: every unpaid one and the latest paid ones. */
const CHALLAN_HISTORY = 10;

/**
 * All D1 access for the Player's vehicle and challans. Every step that moves money is one atomic
 * batch, as in the metro store: the first statement charges the bank only if every condition
 * holds, the next ones write only if it changed a row (`changes()`), so racing requests cannot
 * both pay, and a failed charge changes nothing.
 */
export function vehicleStore(db: Db) {
  const owns = (playerId: string) => sql`exists (select 1 from ${vehicles} where ${vehicles.playerId} = ${playerId})`;

  /** Takes `price` from the bank if `extra` holds; returns the update to batch first. */
  const charge = (playerId: string, price: number, extra: ReturnType<typeof sql>) =>
    db
      .update(lives)
      .set({ bankBalance: sql`${lives.bankBalance} - ${price}` })
      .where(and(eq(lives.playerId, playerId), gte(lives.bankBalance, price), extra))
      .returning({ bankBalance: lives.bankBalance });

  return {
    async get(playerId: string): Promise<{ vehicle: VehicleState | null; challans: Challan[] }> {
      const [row, list] = await Promise.all([
        db.select().from(vehicles).where(eq(vehicles.playerId, playerId)).get(),
        db
          .select()
          .from(challans)
          .where(eq(challans.playerId, playerId))
          .orderBy(sql`${challans.paidAt} is not null`, desc(challans.issuedAt))
          .limit(CHALLAN_HISTORY + 20)
          .all(),
      ]);
      const unpaid = list.filter((c) => c.paidAt === null);
      const paid = list.filter((c) => c.paidAt !== null).slice(0, CHALLAN_HISTORY);
      return {
        vehicle: row
          ? {
              model: row.model as VehicleModel,
              year: row.year,
              fuel: row.fuel,
              pucUntil: row.pucUntil.getTime(),
              insuredUntil: row.insuredUntil.getTime(),
              helmet: row.helmet,
              boughtAt: row.boughtAt.getTime(),
            }
          : null,
        challans: [...unpaid, ...paid].map((c) => ({
          id: c.id,
          offence: c.offence as Offence,
          amount: c.amount,
          issuedAt: c.issuedAt.getTime(),
          paidAt: c.paidAt ? c.paidAt.getTime() : null,
        })),
      };
    },

    /** Buys a vehicle for `price` if the Player has none. Returns the new bank balance, or null. */
    async buy(playerId: string, price: number, v: Omit<VehicleState, "helmet">): Promise<number | null> {
      const paid = charge(playerId, price, sql`not ${owns(playerId)}`);
      const record = db.insert(vehicles).select(
        sql`select ${playerId}, ${v.model}, ${v.year}, ${v.fuel}, ${v.pucUntil}, ${v.insuredUntil}, 0, ${v.boughtAt}
            where changes() > 0`,
      );
      const [rows] = (await db.batch([paid, record])) as [{ bankBalance: number }[], unknown];
      return rows[0]?.bankBalance ?? null;
    },

    /** Pays `rupees` at the pump for `milli` more fuel, if it fits under `tank`. Returns the bank balance, or null. */
    async fuel(playerId: string, milli: number, rupees: number, tank: number): Promise<number | null> {
      const fits = sql`exists (select 1 from ${vehicles} where ${vehicles.playerId} = ${playerId}
        and ${vehicles.fuel} + ${milli} <= ${tank})`;
      const paid = charge(playerId, rupees, fits);
      const fill = db
        .update(vehicles)
        .set({ fuel: sql`${vehicles.fuel} + ${milli}` })
        .where(and(eq(vehicles.playerId, playerId), sql`changes() > 0`));
      const [rows] = (await db.batch([paid, fill])) as [{ bankBalance: number }[], unknown];
      return rows[0]?.bankBalance ?? null;
    },

    /** Renews the PUC certificate or the insurance until `until`. Returns the bank balance, or null. */
    async papers(playerId: string, paper: "puc" | "insurance", price: number, until: number): Promise<number | null> {
      const paid = charge(playerId, price, owns(playerId));
      const set = paper === "puc" ? { pucUntil: new Date(until) } : { insuredUntil: new Date(until) };
      const renew = db
        .update(vehicles)
        .set(set)
        .where(and(eq(vehicles.playerId, playerId), sql`changes() > 0`));
      const [rows] = (await db.batch([paid, renew])) as [{ bankBalance: number }[], unknown];
      return rows[0]?.bankBalance ?? null;
    },

    /** Buys a helmet if the Player has a vehicle and no helmet yet. */
    async helmet(playerId: string, price: number): Promise<number | null> {
      const lacks = sql`exists (select 1 from ${vehicles} where ${vehicles.playerId} = ${playerId}
        and ${vehicles.helmet} = 0)`;
      const paid = charge(playerId, price, lacks);
      const wear = db
        .update(vehicles)
        .set({ helmet: true })
        .where(and(eq(vehicles.playerId, playerId), sql`changes() > 0`));
      const [rows] = (await db.batch([paid, wear])) as [{ bankBalance: number }[], unknown];
      return rows[0]?.bankBalance ?? null;
    },

    /** Pays an unpaid challan of `amount`. Returns the bank balance, or null. */
    async payChallan(playerId: string, id: string, amount: number, now: number): Promise<number | null> {
      const due = sql`exists (select 1 from ${challans} where ${challans.id} = ${id}
        and ${challans.playerId} = ${playerId} and ${challans.paidAt} is null and ${challans.amount} = ${amount})`;
      const paid = charge(playerId, amount, due);
      const close = db
        .update(challans)
        .set({ paidAt: new Date(now) })
        .where(and(eq(challans.id, id), isNull(challans.paidAt), sql`changes() > 0`));
      const [rows] = (await db.batch([paid, close])) as [{ bankBalance: number }[], unknown];
      return rows[0]?.bankBalance ?? null;
    },

    /**
     * Drives somewhere: pays the parking, burns the fuel, starts the trip and files any challans,
     * all only if the Player is not already travelling and the tank holds `fuelUsed`.
     */
    async drive(
      playerId: string,
      trip: { from: Place; to: Place; departsAt: number; arrivesAt: number; fare: number },
      fuelUsed: number,
      fines: { offence: Offence; amount: number }[],
    ): Promise<number | null> {
      const inTransit = sql`exists (select 1 from ${playerLocations}
        where ${playerLocations.playerId} = ${playerId}
        and ${playerLocations.tripFrom} is not null
        and ${playerLocations.arrivesAt} > ${trip.departsAt})`;
      const fuelled = sql`exists (select 1 from ${vehicles} where ${vehicles.playerId} = ${playerId}
        and ${vehicles.fuel} >= ${fuelUsed})`;
      const paid = charge(playerId, trip.fare, sql`not ${inTransit} and ${fuelled}`);
      const burn = db
        .update(vehicles)
        .set({ fuel: sql`${vehicles.fuel} - ${fuelUsed}` })
        .where(and(eq(vehicles.playerId, playerId), sql`changes() > 0`));
      const move = db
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
      const file =
        fines.length === 0
          ? []
          : [
              db.insert(challans).select(
                sql.join(
                  fines.map(
                    (f) =>
                      sql`select ${`${playerId}:${trip.departsAt}:${f.offence}`}, ${playerId}, ${f.offence}, ${f.amount}, ${trip.departsAt}, null where changes() > 0`,
                  ),
                  sql` union all `,
                ),
              ),
            ];
      const [rows] = (await db.batch([paid, burn, move, ...file])) as [{ bankBalance: number }[], ...unknown[]];
      return rows[0]?.bankBalance ?? null;
    },
  };
}
