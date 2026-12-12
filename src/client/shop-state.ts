import { useEffect, useState } from "preact/hooks";
import { moodOf, type Needs, type NeedsMood } from "../shared/needs";
import type { Place } from "../shared/travel";
import { type BagItem, fetchLocation, fetchShop, type ShopState } from "./net/api";
import { toast } from "./toasts";

/**
 * The Player's needs and bag on the client: one copy, refreshed every so often and after every
 * purchase, shared by the HUD, the shop counter and the phone apps. It also notices deliveries
 * arriving (Zwiggy, Zeptoh) and tells the Player, and warns gently when a need runs low.
 */
type Listener = (state: ShopState | null) => void;

let state: ShopState | null = null;
const listeners = new Set<Listener>();
let timer: ReturnType<typeof setTimeout> | null = null;
/** A poll that came due while the tab was hidden: run it when the Player looks again. */
let missed = false;
let lastMood: NeedsMood = "ok";
/** Bag rows that were on their way at the last refresh. */
let pending = new Set<string>();

/** How often needs are re-read while playing (they run down with the World Clock). */
const REFRESH_MS = 20_000;

function publish() {
  for (const l of listeners) l(state);
}

/** What the rider says on arrival, by where the Player is. */
export function arrivalLine(item: Pick<BagItem, "name" | "source">, where: Place["kind"] | null): string {
  const who = item.source === "zeptoh" ? "Zeptoh" : "Zwiggy";
  const how =
    where === "home"
      ? "Dhak dhak! The rider knocks at your door"
      : where === "hub"
        ? "Reception calls: a rider is waiting at the office gate"
        : where === "station"
          ? "The rider found you outside the metro gate (after three calls)"
          : where === "area"
            ? 'The rider pinged your live location and found you on the street ("bhaiya, kaunsi gali?")'
            : "The rider has arrived";
  return `${how}. ${who}: ${item.name} delivered. Open Jhola to eat.`;
}

const LOW_LINES: Record<Exclude<NeedsMood, "ok">, string> = {
  hungry: "Pet mein chuhe daud rahe hain. Kuch kha lo (work goes a little worse when hungry).",
  tired: "Aankhein band ho rahi hain. Chai ya coffee pi lo.",
  both: "Bhookh bhi, neend bhi. Ek chai aur samosa, abhi.",
};

async function announce(arrived: BagItem[]) {
  if (arrived.length === 0) return;
  const where = (await fetchLocation())?.location.place.kind ?? null;
  const first = arrived[0] as BagItem;
  toast(arrivalLine(first, where), "green", first.source === "zeptoh" ? "🛒" : "🛵");
}

function schedule() {
  if (timer) clearTimeout(timer);
  let wait = REFRESH_MS;
  // Wake up just as the next delivery arrives.
  if (state) {
    for (const item of state.bag) {
      const until = item.availableAt - state.now;
      if (until > 0) wait = Math.min(wait, until + 500);
    }
  }
  timer = setTimeout(tick, wait);
}

function tick() {
  timer = null;
  // Nobody sees the HUD in a background tab: skip the read (it counts against the free daily
  // request limit) and catch up on return.
  if (typeof document !== "undefined" && document.hidden) {
    missed = true;
    return;
  }
  void refreshShop();
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || !missed) return;
    missed = false;
    if (listeners.size > 0) void refreshShop();
  });
}

/** Re-reads needs and the bag. Call after anything that changes them. */
export async function refreshShop(): Promise<ShopState | null> {
  missed = false;
  // A failed read keeps the last needs on the HUD and the refresh loop alive.
  const next = await fetchShop().catch(() => null);
  if (next) {
    const arrived = next.bag.filter((i) => pending.has(i.id) && i.availableAt <= next.now);
    pending = new Set(next.bag.filter((i) => i.availableAt > next.now).map((i) => i.id));
    void announce(arrived);
    const mood = moodOf(next.needs);
    if (mood !== "ok" && mood !== lastMood) toast(LOW_LINES[mood], "pink", mood === "tired" ? "😴" : "🍽️");
    lastMood = mood;
    state = next;
    publish();
  }
  if (listeners.size > 0) schedule();
  return next;
}

/** Sets the needs straight from a purchase reply, without waiting for the next read. */
export function setNeeds(needs: Needs) {
  if (!state) return;
  state = { ...state, needs };
  lastMood = moodOf(needs);
  publish();
}

/** The needs and bag, kept fresh while any component uses them. */
export function useShop(): ShopState | null {
  const [value, setValue] = useState(state);
  useEffect(() => {
    listeners.add(setValue);
    if (listeners.size === 1) void refreshShop();
    else setValue(state);
    return () => {
      listeners.delete(setValue);
      if (listeners.size === 0 && timer) {
        clearTimeout(timer);
        timer = null;
      }
    };
  }, []);
  return value;
}
