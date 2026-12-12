import { useEffect, useState } from "preact/hooks";
import { type EconomyResult, type EconomyView, economyPost, fetchEconomy } from "./net/economy";

/**
 * The economy on the client: one copy shared by the money, home and career apps, re-read when an
 * app opens and replaced by the view every change returns.
 */
type Listener = (view: EconomyView | null) => void;

let view: EconomyView | null = null;
const listeners = new Set<Listener>();

function publish() {
  for (const l of listeners) l(view);
}

export async function refreshEconomy(): Promise<EconomyView | null> {
  view = await fetchEconomy().catch(() => null);
  publish();
  return view;
}

/** A re-read on its way, shared by what opens together (at boot: the phone, the family call and Home). */
let opening: Promise<EconomyView | null> | null = null;

/** Re-reads the economy on opening an app or a room, joining a re-read already on its way. */
export function refreshOnOpen(): Promise<EconomyView | null> {
  opening ??= refreshEconomy().finally(() => {
    opening = null;
  });
  return opening;
}

/** Posts a change; on success the returned view becomes the shared one. */
export async function act(path: string, body: unknown = {}): Promise<EconomyResult> {
  const result = await economyPost(path, body);
  if (result.ok) {
    view = result.view;
    publish();
  }
  return result;
}

/** Calls `listener` with every new view (a change made, or a re-read); returns the unsubscribe. */
export function onEconomy(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useEconomy(): EconomyView | null {
  const [state, setState] = useState(view);
  useEffect(() => {
    listeners.add(setState);
    void refreshOnOpen();
    return () => {
      listeners.delete(setState);
    };
  }, []);
  return state;
}

/** Friendly words for the server's error codes. */
export const ECONOMY_ERRORS: Record<string, string> = {
  insufficient_funds: "Balance kam hai. Payment failed (the UPI app is judging you).",
  try_again: "Server busy tha. Ek baar aur try karo.",
  already_here: "You already live here.",
  nothing_due: "Nothing due. Shabaash.",
  no_card: "Get the Udhaar card first.",
  over_limit: "Card limit exceeded. The bank says: maybe not.",
  needs_job: "Bharosa Bank wants a salary slip first.",
  already_have_card: "One card is enough. (Says nobody in Gurugram.)",
  already_owned: "You already have one.",
  no_tanker_needed: "No tanker needed right now.",
  sip_too_small: "SIP minimum is ₹500.",
  nothing_to_redeem: "No units to redeem.",
  too_many_fds: "Five FDs is the limit. Bank manager is tired.",
  no_job: "You need a job to resign from.",
  already_resigned: "Already serving notice.",
  already_interviewed: "Already interviewed for this one this month.",
  opening_closed: "This opening closed.",
  no_offer: "No offer to accept.",
  no_call: "The call ended.",
  already_answered: "Already talked today.",
  bad_amount: "Pick one of the amounts.",
};

export function errorText(code: string): string {
  return ECONOMY_ERRORS[code] ?? `Something went wrong (${code}).`;
}
