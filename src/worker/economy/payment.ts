import { and, eq, gte, type SQL, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { z } from "zod";
import { spendOn } from "../../shared/economy/credit-card";
import { gameMonthKey, gameMonthOf } from "../../shared/jobs/game-time";
import type { Db } from "../db";
import { lives, playerEconomy } from "../db/schema";
import { economyStore } from "./store";
import { syncEconomy } from "./sync";

/** How a counter purchase is paid: from the bank by UPI (the default), or on the Udhaar card. */
export const PayVia = z.enum(["upi", "card"]).default("upi");
export type PayVia = z.infer<typeof PayVia>;

/**
 * Taking the money for a purchase, as statements for the purchase's one atomic batch:
 * `take` goes first and changes exactly one row only if the money can be taken (and `extra`
 * holds), so the purchase's own statements can follow `where changes() > 0` as before; `tail`
 * goes last. After the batch, `settle` (given `take`'s result) says whether it was paid.
 */
export type Payment = {
  via: PayVia;
  price: number;
  take: (extra?: SQL) => BatchItem<"sqlite">;
  tail: BatchItem<"sqlite">[];
  /** The bank balance after paying, or null if nothing was taken (short, over limit, a lost race). */
  settle: (taken: unknown) => Promise<number | null>;
};

/** Pays from the bank balance: guarded on it covering the price. */
export function bankPayment(db: Db, playerId: string, price: number, note: string): Payment {
  return {
    via: "upi",
    price,
    take: (extra) =>
      db
        .update(lives)
        .set({ bankBalance: sql`${lives.bankBalance} - ${price}`, txnNote: note })
        .where(and(eq(lives.playerId, playerId), gte(lives.bankBalance, price), extra))
        .returning({ bankBalance: lives.bankBalance }),
    tail: [],
    settle: async (taken) => (taken as { bankBalance: number }[])[0]?.bankBalance ?? null,
  };
}

/**
 * Pays on the Udhaar card: the economy document (brought up to date first, so the spend lands on
 * the right statement) is saved with the spend only if it is still at the revision read; a card
 * line goes in the UPI history only if that save happened. Server-authoritative: the limit is
 * checked here, never by the client.
 */
export async function cardPayment(
  db: Db,
  playerId: string,
  price: number,
  note: string,
  now: number,
): Promise<Payment | { error: "no_card" | "over_limit" }> {
  const { state, rev } = await syncEconomy(db, playerId, now);
  if (!state.card) return { error: "no_card" };
  const card = spendOn(state.card, { label: note, amount: price, month: gameMonthKey(gameMonthOf(now)) });
  if (!card) return { error: "over_limit" };
  const next = crypto.randomUUID();
  const store = economyStore(db);
  const saved = sql`exists (select 1 from ${playerEconomy} where ${playerEconomy.playerId} = ${playerId} and ${playerEconomy.rev} = ${next})`;
  return {
    via: "card",
    price,
    take: (extra) =>
      db
        .update(playerEconomy)
        .set({ state: { ...state, card }, rev: next })
        .where(and(eq(playerEconomy.playerId, playerId), eq(playerEconomy.rev, rev), extra)),
    tail: [store.cardTxn(playerId, saved, price, `Udhaar card: ${note}`, now)],
    settle: async () => {
      const row = await db
        .select({ rev: playerEconomy.rev })
        .from(playerEconomy)
        .where(eq(playerEconomy.playerId, playerId))
        .get();
      return row?.rev === next ? await store.balance(playerId) : null;
    },
  };
}

/** The payment for `via`, or why the card cannot pay. */
export async function paymentFor(
  db: Db,
  playerId: string,
  via: PayVia,
  price: number,
  note: string,
  now: number,
): Promise<Payment | { error: "no_card" | "over_limit" }> {
  return via === "card" ? cardPayment(db, playerId, price, note, now) : bankPayment(db, playerId, price, note);
}

/** A card refusal as the API answers it. */
export function cardRefused(error: "no_card" | "over_limit") {
  return Response.json({ error }, { status: error === "no_card" ? 409 : 402 });
}

/** Runs `take`, then the purchase's statements, then `tail`, as one batch; returns `settle`'s answer. */
export async function runPaid(db: Db, pay: Payment, rest: BatchItem<"sqlite">[], extra?: SQL): Promise<number | null> {
  const results = (await (db as unknown as { batch: (q: BatchItem<"sqlite">[]) => Promise<unknown[]> }).batch([
    pay.take(extra),
    ...rest,
    ...pay.tail,
  ])) as unknown[];
  return pay.settle(results[0]);
}
