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
  no_flatmates: "Flatmates toh shared flat mein milte hain.",
  not_your_chore: "Is hafte ye tumhari baari nahi hai. Rota dekho.",
  nothing_to_answer: "Aaj flat mein sab shaant hai.",
  not_home: "Ghar jaake banao. Kitchen ghar pe hai.",
  no_kitchen: "Kitchen chahiye: 1RK ya flat mein shift karo. (PG mein mess hai.)",
  missing_ingredients: "Saamaan kam hai. Sabzi Wala aur kirana se le aao.",
  bag_full: "Jhola full hai. Kuch kha lo pehle.",
  in_transit: "Raaste mein ho. Pehle pahuncho.",
  no_gully_here: "Gully cricket mohalle mein hota hai, apni gali ya kisi colony mein.",
  kids_not_out: "Bachche abhi school/tuition mein hain. Shaam 4-7, ya weekend pe.",
  already_played: "Aaj khel liya. Kal phir, warna mummy daantegi.",
  no_match_on: "Abhi koi match nahi chal raha. Shaam 7:30 baje se.",
  already_watched: "Ye match dekh liya. Highlights kal.",
  unknown_match: "Ye match schedule mein nahi hai.",
  not_in_delhi: "Tickets sirf Dilli Gate Stadium ke Delhi home matches ke.",
  sales_closed: "Ticket sales band. Toss ho gaya.",
  already_have_ticket: "Is match ka ticket pehle se hai.",
  no_ticket: "Ticket ke bina gate pe entry nahi.",
  already_attended: "Ho aaye stadium. Gala abhi bhi baitha hai.",
  has_licence: "Licence pehle se hai. Wallet mein rakho.",
  has_learner: "Learner's licence pehle se hai. 30 din ruko, phir slot.",
  no_such_slot: "Ye slot nahi hai.",
  learner_wait: "Learner's ke 30 din poore nahi hue.",
  needs_learner: "Pehle learner's licence (ya purana expire ho gaya).",
  has_slot: "Ek slot already booked hai.",
  no_slot_now: "Abhi tumhara slot nahi hai. Time pe RTO pahuncho.",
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
