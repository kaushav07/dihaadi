import { and, eq, gte, sql } from "drizzle-orm";
import type { MetroState } from "../../shared/metro-trip";
import { placeKey } from "../../shared/travel";
import type { Db } from "../db";
import { lives, metroCards, metroPasses, playerLocations } from "../db/schema";

/**
 * All D1 access for the metro: the Smart Card, tokens and the fare gates. Every step that moves
 * money is one atomic batch in the pattern of the ride and food stores: the first statement
 * charges only if every condition holds, the second writes only if the first changed a row
 * (`changes()`), so two requests racing cannot both pay or both pass.
 */
/** What tapping out clears: everything about the journey inside the gates. */
const OUT = {
  entryStationId: null,
  enteredAt: null,
  entryMedia: null,
  entrySystem: null,
  entryTokenFare: null,
  entryQrToStationId: null,
  entryQrPremium: null,
};

export function metroStore(db: Db) {
  const inside = (playerId: string) => sql`exists (select 1 from ${metroPasses}
    where ${metroPasses.playerId} = ${playerId} and ${metroPasses.entryStationId} is not null)`;
  const hasCard = (playerId: string) =>
    sql`exists (select 1 from ${metroCards} where ${metroCards.playerId} = ${playerId})`;

  return {
    async get(playerId: string): Promise<MetroState> {
      const [card, pass] = await Promise.all([
        db.select().from(metroCards).where(eq(metroCards.playerId, playerId)).get(),
        db.select().from(metroPasses).where(eq(metroPasses.playerId, playerId)).get(),
      ]);
      return {
        card: card ? { balance: card.balance, deposit: card.deposit } : null,
        token:
          pass?.tokenStationId && pass.tokenFare !== null && pass.tokenBoughtAt
            ? { stationId: pass.tokenStationId, fare: pass.tokenFare, boughtAt: pass.tokenBoughtAt.getTime() }
            : null,
        qr:
          pass?.qrFromStationId && pass.qrToStationId && pass.qrFare !== null && pass.qrBoughtAt
            ? {
                from: pass.qrFromStationId,
                to: pass.qrToStationId,
                fare: pass.qrFare,
                premium: pass.qrPremium ?? false,
                boughtAt: pass.qrBoughtAt.getTime(),
              }
            : null,
        inside:
          pass?.entryStationId && pass.enteredAt
            ? {
                stationId: pass.entryStationId,
                enteredAt: pass.enteredAt.getTime(),
                media: pass.entryMedia === "token" ? "token" : pass.entryMedia === "qr" ? "qr" : "card",
                system: pass.entrySystem === "rrts" ? "rrts" : "dmrc",
                tokenFare: pass.entryTokenFare ?? 0,
                ...(pass.entryQrToStationId
                  ? { qrTo: pass.entryQrToStationId, qrPremium: pass.entryQrPremium ?? false }
                  : {}),
              }
            : null,
      };
    },

    /** Pays `deposit + value` from the bank for a new card. Returns the new bank balance, or null. */
    async buyCard(playerId: string, deposit: number, value: number, now: number): Promise<number | null> {
      const price = deposit + value;
      const charge = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} - ${price}`, txnNote: "Metro smart card (deposit + value)" })
        .where(and(eq(lives.playerId, playerId), gte(lives.bankBalance, price), sql`not ${hasCard(playerId)}`))
        .returning({ bankBalance: lives.bankBalance });
      const record = db
        .insert(metroCards)
        .select(sql`select ${playerId}, ${value}, ${deposit}, ${now} where changes() > 0`);
      const [paid] = (await db.batch([charge, record])) as [{ bankBalance: number }[], unknown];
      return paid[0]?.bankBalance ?? null;
    },

    /** Moves `amount` from the bank onto the card, if it stays under `max`. Returns both balances, or null. */
    async recharge(playerId: string, amount: number, max: number): Promise<{ bank: number; card: number } | null> {
      const fits = sql`exists (select 1 from ${metroCards} where ${metroCards.playerId} = ${playerId}
        and ${metroCards.balance} + ${amount} <= ${max})`;
      const charge = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} - ${amount}`, txnNote: "Metro card recharge" })
        .where(and(eq(lives.playerId, playerId), gte(lives.bankBalance, amount), fits))
        .returning({ bankBalance: lives.bankBalance });
      const topUp = db
        .insert(metroCards)
        .select(sql`select ${playerId}, ${amount}, 0, 0 where changes() > 0`)
        .onConflictDoUpdate({
          target: metroCards.playerId,
          set: { balance: sql`${metroCards.balance} + excluded.balance` },
        })
        .returning({ balance: metroCards.balance });
      const [paid, card] = (await db.batch([charge, topUp])) as [{ bankBalance: number }[], { balance: number }[]];
      const bank = paid[0]?.bankBalance;
      const left = card[0]?.balance;
      return bank === undefined || left === undefined ? null : { bank, card: left };
    },

    /**
     * Pays for a token at a station, unless the Player already holds a live token or is inside.
     * `liveSince` is the purchase time after which a held token still counts.
     */
    async buyToken(
      playerId: string,
      stationId: string,
      fare: number,
      now: number,
      liveSince: number,
    ): Promise<number | null> {
      const holding = sql`exists (select 1 from ${metroPasses} where ${metroPasses.playerId} = ${playerId}
        and ${metroPasses.tokenStationId} is not null and ${metroPasses.tokenBoughtAt} > ${liveSince})`;
      const charge = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} - ${fare}`, txnNote: "Metro token" })
        .where(
          and(
            eq(lives.playerId, playerId),
            gte(lives.bankBalance, fare),
            sql`not ${holding}`,
            sql`not ${inside(playerId)}`,
          ),
        )
        .returning({ bankBalance: lives.bankBalance });
      const record = db
        .insert(metroPasses)
        .select(
          sql`select ${playerId}, ${stationId}, ${fare}, ${now}, null, null, null, null, null, null, null, null, null, null, null, null where changes() > 0`,
        )
        .onConflictDoUpdate({
          target: metroPasses.playerId,
          set: {
            tokenStationId: sql`excluded.token_station_id`,
            tokenFare: sql`excluded.token_fare`,
            tokenBoughtAt: sql`excluded.token_bought_at`,
          },
        });
      const [paid] = (await db.batch([charge, record])) as [{ bankBalance: number }[], unknown];
      return paid[0]?.bankBalance ?? null;
    },

    /**
     * Taps in with the card (an NCMC card, so Namo Bharat's gates take it too) if it holds at least
     * `minBalance`. True if the gate opened.
     */
    async tapInCard(
      playerId: string,
      stationId: string,
      minBalance: number,
      now: number,
      system: "dmrc" | "rrts" = "dmrc",
    ): Promise<boolean> {
      const enough = sql`exists (select 1 from ${metroCards} where ${metroCards.playerId} = ${playerId}
        and ${metroCards.balance} >= ${minBalance})`;
      const rows = await db
        .insert(metroPasses)
        .select(
          sql`select ${playerId}, null, null, null, ${stationId}, ${now}, 'card', null, ${system}, null, null, null, null, null, null, null
            where ${enough} and not ${inside(playerId)}`,
        )
        .onConflictDoUpdate({
          target: metroPasses.playerId,
          set: {
            entryStationId: sql`excluded.entry_station_id`,
            enteredAt: sql`excluded.entered_at`,
            entryMedia: sql`excluded.entry_media`,
            entrySystem: sql`excluded.entry_system`,
            entryTokenFare: sql`null`,
            entryQrToStationId: sql`null`,
            entryQrPremium: sql`null`,
          },
        })
        .returning({ playerId: metroPasses.playerId });
      return rows.length > 0;
    },

    /**
     * Buys a Namo Bharat QR ticket from `from` to `to` for `fare` (standard or premium coach),
     * unless the Player still holds a live unused one. Returns the new bank balance, or null.
     */
    async buyQr(
      playerId: string,
      qr: { from: string; to: string; fare: number; premium: boolean },
      now: number,
      liveSince: number,
    ): Promise<number | null> {
      const holding = sql`exists (select 1 from ${metroPasses} where ${metroPasses.playerId} = ${playerId}
        and ${metroPasses.qrFromStationId} is not null and ${metroPasses.qrBoughtAt} > ${liveSince})`;
      const charge = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} - ${qr.fare}`, txnNote: "Namo Bharat QR ticket" })
        .where(and(eq(lives.playerId, playerId), gte(lives.bankBalance, qr.fare), sql`not ${holding}`))
        .returning({ bankBalance: lives.bankBalance });
      const record = db
        .insert(metroPasses)
        .select(
          sql`select ${playerId}, null, null, null, null, null, null, null, null, ${qr.from}, ${qr.to}, ${qr.fare}, ${qr.premium ? 1 : 0}, ${now}, null, null where changes() > 0`,
        )
        .onConflictDoUpdate({
          target: metroPasses.playerId,
          set: {
            qrFromStationId: sql`excluded.qr_from_station_id`,
            qrToStationId: sql`excluded.qr_to_station_id`,
            qrFare: sql`excluded.qr_fare`,
            qrPremium: sql`excluded.qr_premium`,
            qrBoughtAt: sql`excluded.qr_bought_at`,
          },
        });
      const [paid] = (await db.batch([charge, record])) as [{ bankBalance: number }[], unknown];
      return paid[0]?.bankBalance ?? null;
    },

    /**
     * Scans the QR ticket at Namo Bharat's gates: only a live ticket from this station, while
     * outside. `covers` is the standard fare it pays for. True if the gate opened.
     */
    async tapInQr(
      playerId: string,
      stationId: string,
      liveSince: number,
      now: number,
      covers: number,
    ): Promise<boolean> {
      const rows = await db
        .update(metroPasses)
        .set({
          entryStationId: stationId,
          enteredAt: new Date(now),
          entryMedia: "qr",
          entrySystem: "rrts",
          entryTokenFare: covers,
          entryQrToStationId: sql`${metroPasses.qrToStationId}`,
          entryQrPremium: sql`${metroPasses.qrPremium}`,
          qrFromStationId: null,
          qrToStationId: null,
          qrFare: null,
          qrPremium: null,
          qrBoughtAt: null,
        })
        .where(
          and(
            eq(metroPasses.playerId, playerId),
            eq(metroPasses.qrFromStationId, stationId),
            sql`${metroPasses.qrBoughtAt} > ${liveSince}`,
            sql`${metroPasses.entryStationId} is null`,
          ),
        )
        .returning({ playerId: metroPasses.playerId });
      return rows.length > 0;
    },

    /** Drops the token into the gate: only a live token bought at this station. True if the gate opened. */
    async tapInToken(playerId: string, stationId: string, liveSince: number, now: number): Promise<boolean> {
      const rows = await db
        .update(metroPasses)
        .set({
          entryStationId: stationId,
          enteredAt: new Date(now),
          entryMedia: "token",
          entrySystem: "dmrc",
          entryTokenFare: sql`${metroPasses.tokenFare}`,
          tokenStationId: null,
          tokenFare: null,
          tokenBoughtAt: null,
        })
        .where(
          and(
            eq(metroPasses.playerId, playerId),
            eq(metroPasses.tokenStationId, stationId),
            sql`${metroPasses.tokenBoughtAt} > ${liveSince}`,
            sql`${metroPasses.entryStationId} is null`,
          ),
        )
        .returning({ playerId: metroPasses.playerId });
      return rows.length > 0;
    },

    /**
     * Boards a train: records the ride as a trip (the fare is paid at the exit gate), only while
     * the Player is inside the paid area and not already riding. True if the train left with them.
     */
    async ride(
      playerId: string,
      trip: { fromStationId: string; toStationId: string; departsAt: number; arrivesAt: number },
    ): Promise<boolean> {
      const riding = sql`exists (select 1 from ${playerLocations}
        where ${playerLocations.playerId} = ${playerId}
        and ${playerLocations.tripFrom} is not null
        and ${playerLocations.arrivesAt} > ${trip.departsAt})`;
      const from = placeKey({ kind: "station", id: trip.fromStationId });
      const to = placeKey({ kind: "station", id: trip.toStationId });
      const rows = await db
        .insert(playerLocations)
        .select(
          sql`select ${playerId}, ${to}, ${from}, ${trip.departsAt}, ${trip.arrivesAt}, 0
            where ${inside(playerId)} and not ${riding}`,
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
        })
        .returning({ playerId: playerLocations.playerId });
      return rows.length > 0;
    },

    /**
     * Boards a Namo Bharat premium coach: pays the premium over the standard fare from the bank
     * and records the ride, in one batch, under the same conditions as `ride`. Returns the new
     * bank balance, or null if nothing happened (not inside, already riding, or short of money).
     */
    async ridePremium(
      playerId: string,
      trip: { fromStationId: string; toStationId: string; departsAt: number; arrivesAt: number },
      surcharge: number,
    ): Promise<number | null> {
      const riding = sql`exists (select 1 from ${playerLocations}
        where ${playerLocations.playerId} = ${playerId}
        and ${playerLocations.tripFrom} is not null
        and ${playerLocations.arrivesAt} > ${trip.departsAt})`;
      const charge = db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} - ${surcharge}` })
        .where(
          and(
            eq(lives.playerId, playerId),
            gte(lives.bankBalance, surcharge),
            sql`${inside(playerId)}`,
            sql`not ${riding}`,
          ),
        )
        .returning({ bankBalance: lives.bankBalance });
      const from = placeKey({ kind: "station", id: trip.fromStationId });
      const to = placeKey({ kind: "station", id: trip.toStationId });
      const record = db
        .insert(playerLocations)
        .select(
          sql`select ${playerId}, ${to}, ${from}, ${trip.departsAt}, ${trip.arrivesAt}, ${surcharge}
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

    /** Taps out with the card, taking `charge` off it. Returns the card's new balance, or null. */
    async tapOutCard(playerId: string, charge: number): Promise<number | null> {
      const byCard = sql`exists (select 1 from ${metroPasses} where ${metroPasses.playerId} = ${playerId}
        and ${metroPasses.entryStationId} is not null and ${metroPasses.entryMedia} = 'card')`;
      const pay = db
        .update(metroCards)
        .set({ balance: sql`${metroCards.balance} - ${charge}` })
        .where(and(eq(metroCards.playerId, playerId), gte(metroCards.balance, charge), byCard))
        .returning({ balance: metroCards.balance });
      const out = db
        .update(metroPasses)
        .set(OUT)
        .where(and(eq(metroPasses.playerId, playerId), sql`changes() > 0`));
      const [paid] = (await db.batch([pay, out])) as [{ balance: number }[], unknown];
      return paid[0]?.balance ?? null;
    },

    /**
     * Gives the token back to the exit gate (or scans the QR ticket at Namo Bharat's), paying
     * `excess` from the bank at the counter first when the journey cost more than the ticket.
     * Returns the bank balance, or null.
     */
    async tapOutToken(playerId: string, excess: number, media: "token" | "qr" = "token"): Promise<number | null> {
      const byToken = sql`exists (select 1 from ${metroPasses} where ${metroPasses.playerId} = ${playerId}
        and ${metroPasses.entryStationId} is not null and ${metroPasses.entryMedia} = ${media})`;
      const pay = db
        .update(lives)
        .set({
          bankBalance: sql`${lives.bankBalance} - ${excess}`,
          txnNote: media === "qr" ? "Namo Bharat excess fare" : "Metro excess fare",
        })
        .where(and(eq(lives.playerId, playerId), excess > 0 ? gte(lives.bankBalance, excess) : undefined, byToken))
        .returning({ bankBalance: lives.bankBalance });
      const out = db
        .update(metroPasses)
        .set(OUT)
        .where(and(eq(metroPasses.playerId, playerId), sql`changes() > 0`));
      const [paid] = (await db.batch([pay, out])) as [{ bankBalance: number }[], unknown];
      return paid[0]?.bankBalance ?? null;
    },
  };
}
