import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { type Place, placeKey } from "../../shared/travel";
import {
  type Challan,
  MODELS,
  type Offence,
  type VehicleKind,
  type VehicleModel,
  type VehicleState,
} from "../../shared/vehicle";
import type { Db } from "../db";
import { challans, licences, lives, playerLocations, vehicles } from "../db/schema";

/** What `vehicleStore.get` reads: the Player's vehicles, challans and licences. */
export type VehicleRecord = {
  vehicles: VehicleState[];
  challans: Challan[];
  licences: VehicleKind[];
  /** Price paid per vehicle id (0 for old rows). */
  paid: Record<string, number>;
  /** Challans since each vehicle was bought, per vehicle id. */
  challanCounts: Record<string, number>;
};

/** Challans shown on the phone: every unpaid one and the latest paid ones. */
const CHALLAN_HISTORY = 10;

/**
 * All D1 access for the Player's vehicle and challans. Every step that moves money is one atomic
 * batch, as in the metro store: the first statement charges the bank only if every condition
 * holds, the next ones write only if it changed a row (`changes()`), so racing requests cannot
 * both pay, and a failed charge changes nothing.
 */
export function vehicleStore(db: Db) {
  /** The Player owns this vehicle, and (with `extra`) it meets the condition too. */
  const owns = (playerId: string, id: string, extra = sql`1`) =>
    sql`exists (select 1 from ${vehicles} where ${vehicles.id} = ${id} and ${vehicles.playerId} = ${playerId} and ${extra})`;
  const mine = (playerId: string, id: string) => and(eq(vehicles.id, id), eq(vehicles.playerId, playerId));

  /** Takes `price` from the bank if `extra` holds; returns the update to batch first. */
  const charge = (playerId: string, price: number, extra: ReturnType<typeof sql>, note: string) =>
    db
      .update(lives)
      .set({ bankBalance: sql`${lives.bankBalance} - ${price}`, txnNote: note })
      .where(and(eq(lives.playerId, playerId), gte(lives.bankBalance, price), extra))
      .returning({ bankBalance: lives.bankBalance });

  return {
    async get(playerId: string): Promise<VehicleRecord> {
      const [rows, list, held] = await Promise.all([
        db.select().from(vehicles).where(eq(vehicles.playerId, playerId)).orderBy(vehicles.boughtAt).all(),
        db
          .select()
          .from(challans)
          .where(eq(challans.playerId, playerId))
          .orderBy(sql`${challans.paidAt} is not null`, desc(challans.issuedAt))
          .limit(CHALLAN_HISTORY + 20)
          .all(),
        db.select().from(licences).where(eq(licences.playerId, playerId)).all(),
      ]);
      const challanCounts: Record<string, number> = {};
      for (const row of rows) {
        const counted = await db
          .select({ n: sql<number>`count(*)` })
          .from(challans)
          .where(and(eq(challans.playerId, playerId), gte(challans.issuedAt, row.boughtAt)))
          .get();
        challanCounts[row.id] = counted?.n ?? 0;
      }
      const unpaid = list.filter((c) => c.paidAt === null);
      const paid = list.filter((c) => c.paidAt !== null).slice(0, CHALLAN_HISTORY);
      return {
        vehicles: rows.map((row) => ({
          id: row.id,
          model: row.model as VehicleModel,
          year: row.year,
          fuel: row.fuel,
          pucUntil: row.pucUntil.getTime(),
          insuredUntil: row.insuredUntil.getTime(),
          helmet: row.helmet,
          boughtAt: row.boughtAt.getTime(),
          rcTransferred: row.rcTransferred,
          impoundedAt: row.impoundedAt ? row.impoundedAt.getTime() : null,
        })),
        challans: [...unpaid, ...paid].map((c) => ({
          id: c.id,
          offence: c.offence as Offence,
          amount: c.amount,
          issuedAt: c.issuedAt.getTime(),
          paidAt: c.paidAt ? c.paidAt.getTime() : null,
        })),
        licences: held.map((l) => l.kind as VehicleKind),
        paid: Object.fromEntries(rows.map((row) => [row.id, row.price])),
        challanCounts,
      };
    },

    /**
     * Buys a vehicle for `price` while the Player has fewer than `max` and has not bought this one
     * (`v.id`) already. Returns the new bank balance, or null.
     */
    async buy(
      playerId: string,
      price: number,
      v: Omit<VehicleState, "helmet" | "impoundedAt">,
      max: number,
    ): Promise<number | null> {
      const room = sql`(select count(*) from ${vehicles} where ${vehicles.playerId} = ${playerId}) < ${max}
        and not exists (select 1 from ${vehicles} where ${vehicles.id} = ${v.id})`;
      const paid = charge(playerId, price, room, `Bought a ${MODELS[v.model].name} on OldX`);
      const record = db.insert(vehicles).select(
        sql`select ${v.id}, ${playerId}, ${v.model}, ${v.year}, ${v.fuel}, ${v.pucUntil}, ${v.insuredUntil}, 0, ${v.boughtAt}, ${price}, ${v.rcTransferred ? 1 : 0}, null
            where changes() > 0`,
      );
      const [rows] = (await db.batch([paid, record])) as [{ bankBalance: number }[], unknown];
      return rows[0]?.bankBalance ?? null;
    },

    /** Pays `rupees` at the pump for `milli` more fuel, if it fits under `tank`. Returns the bank balance, or null. */
    async fuel(playerId: string, id: string, milli: number, rupees: number, tank: number): Promise<number | null> {
      const fits = owns(playerId, id, sql`${vehicles.fuel} + ${milli} <= ${tank} and ${vehicles.impoundedAt} is null`);
      const paid = charge(playerId, rupees, fits, "Fuel at the pump");
      const fill = db
        .update(vehicles)
        .set({ fuel: sql`${vehicles.fuel} + ${milli}` })
        .where(and(mine(playerId, id), sql`changes() > 0`));
      const [rows] = (await db.batch([paid, fill])) as [{ bankBalance: number }[], unknown];
      return rows[0]?.bankBalance ?? null;
    },

    /** Renews the PUC certificate or the insurance until `until`. Returns the bank balance, or null. */
    async papers(
      playerId: string,
      id: string,
      paper: "puc" | "insurance",
      price: number,
      until: number,
    ): Promise<number | null> {
      const paid = charge(
        playerId,
        price,
        owns(playerId, id),
        paper === "puc" ? "PUC certificate" : "Vehicle insurance",
      );
      const set = paper === "puc" ? { pucUntil: new Date(until) } : { insuredUntil: new Date(until) };
      const renew = db
        .update(vehicles)
        .set(set)
        .where(and(mine(playerId, id), sql`changes() > 0`));
      const [rows] = (await db.batch([paid, renew])) as [{ bankBalance: number }[], unknown];
      return rows[0]?.bankBalance ?? null;
    },

    /** Buys a helmet if the Player has a vehicle and no helmet yet. */
    async helmet(playerId: string, id: string, price: number): Promise<number | null> {
      const paid = charge(playerId, price, owns(playerId, id, sql`${vehicles.helmet} = 0`), "Helmet");
      const wear = db
        .update(vehicles)
        .set({ helmet: true })
        .where(and(mine(playerId, id), sql`changes() > 0`));
      const [rows] = (await db.batch([paid, wear])) as [{ bankBalance: number }[], unknown];
      return rows[0]?.bankBalance ?? null;
    },

    /** Pays an unpaid challan of `amount`. Returns the bank balance, or null. */
    async payChallan(playerId: string, id: string, amount: number, now: number): Promise<number | null> {
      const due = sql`exists (select 1 from ${challans} where ${challans.id} = ${id}
        and ${challans.playerId} = ${playerId} and ${challans.paidAt} is null and ${challans.amount} = ${amount})`;
      const paid = charge(playerId, amount, due, "eChallan paid");
      const close = db
        .update(challans)
        .set({ paidAt: new Date(now) })
        .where(and(eq(challans.id, id), isNull(challans.paidAt), sql`changes() > 0`));
      const [rows] = (await db.batch([paid, close])) as [{ bankBalance: number }[], unknown];
      return rows[0]?.bankBalance ?? null;
    },

    /**
     * Drives somewhere in vehicle `id`: pays the parking, burns the fuel, starts the trip and files
     * any challans, all only if the Player is not already travelling, the vehicle is not in the
     * pound and the tank holds `fuelUsed`. `towed` sends it to the pound when the trip ends.
     */
    async drive(
      playerId: string,
      id: string,
      trip: { from: Place; to: Place; departsAt: number; arrivesAt: number; fare: number },
      fuelUsed: number,
      fines: { offence: Offence; amount: number }[],
      towed: boolean,
    ): Promise<number | null> {
      const inTransit = sql`exists (select 1 from ${playerLocations}
        where ${playerLocations.playerId} = ${playerId}
        and ${playerLocations.tripFrom} is not null
        and ${playerLocations.arrivesAt} > ${trip.departsAt})`;
      const fuelled = owns(playerId, id, sql`${vehicles.fuel} >= ${fuelUsed} and ${vehicles.impoundedAt} is null`);
      const paid = charge(playerId, trip.fare, sql`not ${inTransit} and ${fuelled}`, "Parking");
      const burn = db
        .update(vehicles)
        .set({
          fuel: sql`${vehicles.fuel} - ${fuelUsed}`,
          ...(towed ? { impoundedAt: new Date(trip.arrivesAt) } : {}),
        })
        .where(and(mine(playerId, id), sql`changes() > 0`));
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
              // One VALUES list: D1 allows only five terms in a compound select, and there are seven offences.
              db.insert(challans).select(
                sql`select * from (values ${sql.join(
                  fines.map(
                    (f) =>
                      sql`(${`${playerId}:${trip.departsAt}:${f.offence}`}, ${playerId}, ${f.offence}, ${f.amount}, ${trip.departsAt}, null)`,
                  ),
                  sql`, `,
                )}) where changes() > 0`,
              ),
            ];
      const [rows] = (await db.batch([paid, burn, move, ...file])) as [{ bankBalance: number }[], ...unknown[]];
      return rows[0]?.bankBalance ?? null;
    },

    /**
     * Sells the vehicle for `value`: clears the unpaid challans out of it and banks the rest, all
     * in one batch, and only while the Player still owns it, is not on the road and owes exactly
     * `challansDue` (a drive filed since the quote changes the price). Returns the bank balance, or null.
     */
    async sell(
      playerId: string,
      id: string,
      sale: { value: number; challansDue: number; now: number; note: string },
    ): Promise<number | null> {
      const net = sale.value - sale.challansDue;
      const owed = sql`(select coalesce(sum(${challans.amount}), 0) from ${challans}
        where ${challans.playerId} = ${playerId} and ${challans.paidAt} is null)`;
      const onRoad = sql`exists (select 1 from ${playerLocations}
        where ${playerLocations.playerId} = ${playerId}
        and ${playerLocations.tripFrom} is not null
        and ${playerLocations.arrivesAt} > ${sale.now})`;
      const credit = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} + ${net}`, txnNote: sale.note })
        .where(
          and(
            eq(lives.playerId, playerId),
            owns(playerId, id, sql`${vehicles.impoundedAt} is null`),
            sql`${owed} = ${sale.challansDue}`,
            sql`not ${onRoad}`,
            sql`${lives.bankBalance} + ${net} >= 0`,
          ),
        )
        .returning({ bankBalance: lives.bankBalance });
      const hand = db.delete(vehicles).where(and(mine(playerId, id), sql`changes() > 0`));
      const clear = db
        .update(challans)
        .set({ paidAt: new Date(sale.now) })
        .where(and(eq(challans.playerId, playerId), isNull(challans.paidAt), sql`changes() > 0`));
      const [rows] = (await db.batch([credit, hand, clear])) as [{ bankBalance: number }[], ...unknown[]];
      return rows[0]?.bankBalance ?? null;
    },

    /** Pays `fee` at the pound to get towed vehicle `id` back. Returns the bank balance, or null. */
    async release(playerId: string, id: string, fee: number): Promise<number | null> {
      const paid = charge(
        playerId,
        fee,
        owns(playerId, id, sql`${vehicles.impoundedAt} is not null`),
        "Towing and pound fee",
      );
      const back = db
        .update(vehicles)
        .set({ impoundedAt: null })
        .where(and(mine(playerId, id), sql`changes() > 0`));
      const [rows] = (await db.batch([paid, back])) as [{ bankBalance: number }[], unknown];
      return rows[0]?.bankBalance ?? null;
    },

    /** Pays the RTO `fee` to put vehicle `id`'s RC in the Player's name. Returns the bank balance, or null. */
    async transferRc(playerId: string, id: string, fee: number): Promise<number | null> {
      const paid = charge(
        playerId,
        fee,
        owns(playerId, id, sql`${vehicles.rcTransferred} = 0`),
        "RC transfer at the RTO",
      );
      const done = db
        .update(vehicles)
        .set({ rcTransferred: true })
        .where(and(mine(playerId, id), sql`changes() > 0`));
      const [rows] = (await db.batch([paid, done])) as [{ bankBalance: number }[], unknown];
      return rows[0]?.bankBalance ?? null;
    },

    /**
     * Sits the licence test for `kind`: pays `fee` (passed or not) unless the Player already holds
     * that licence, and files the licence if `passed`. Returns the bank balance, or null.
     */
    async licence(
      playerId: string,
      kind: VehicleKind,
      fee: number,
      passed: boolean,
      now: number,
    ): Promise<number | null> {
      const lacks = sql`not exists (select 1 from ${licences} where ${licences.playerId} = ${playerId} and ${licences.kind} = ${kind})`;
      const paid = charge(
        playerId,
        fee,
        lacks,
        kind === "car" ? "Driving licence test (LMV)" : "Driving licence test (MCWG)",
      );
      const file = passed
        ? [db.insert(licences).select(sql`select ${playerId}, ${kind}, ${now} where changes() > 0`)]
        : [];
      const [rows] = (await db.batch([paid, ...file])) as [{ bankBalance: number }[], ...unknown[]];
      return rows[0]?.bankBalance ?? null;
    },
  };
}
