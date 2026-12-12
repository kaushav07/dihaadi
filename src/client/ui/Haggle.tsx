import { useState } from "preact/hooks";
import {
  type HaggleMove,
  type HaggleState,
  haggleDay,
  haggleSeed,
  haggleStep,
  offerChoices,
  offerRange,
  startHaggle,
} from "../../shared/haggle";
import type { ShopItem } from "../../shared/schema/shop";
import { formatRupees } from "../juice";
import type { HaggleBuy } from "../net/api";
import "./Haggle.css";

/** A haggle in progress at the counter: where it stands and the moves that got it there. */
export type Haggling = { item: ShopItem; day: string; moves: HaggleMove[]; state: HaggleState };

/** Starts haggling over `item` at `shop` today (real time `now`). */
export function beginHaggle(shop: string, item: ShopItem, now = Date.now()): Haggling {
  const day = haggleDay(now);
  return { item, day, moves: [], state: startHaggle(item.price, haggleSeed(shop, item.id, day)) };
}

/** One more move. */
export function moveHaggle(h: Haggling, move: HaggleMove): Haggling {
  const state = haggleStep(h.state, move);
  return state === h.state ? h : { ...h, moves: [...h.moves, move], state };
}

/** What the server needs to price the deal. */
export function haggleBuy(h: Haggling): HaggleBuy {
  return { day: h.day, moves: h.moves };
}

/** His patience as cups of chai: full ones left, empty ones spent. */
export function patienceCups(state: HaggleState): string {
  const left = Math.max(0, state.patience);
  return "☕".repeat(left) + "·".repeat(Math.max(0, state.setup.patience - left));
}

/** The slider's starting value: halfway between his floor-ish third and his ask, on its step. */
export function sliderStart(state: HaggleState): number {
  const { min, max, step } = offerRange(state);
  const from = state.offer !== null ? Math.max(min, state.offer + step) : min;
  return Math.min(max, Math.round((from + max) / 2 / step) * step);
}

/**
 * The haggle at a stall: the hawker's line and ask, his patience, quick counter-offers and a
 * slider, "Theek hai" to take his price and "Rehne do" to walk off (which may bring a call-back).
 * `onDeal` buys at the agreed price; `onDone` goes back to the stall's menu.
 */
export function Haggle({
  haggling,
  name,
  busy,
  onMove,
  onDeal,
  onDone,
}: {
  haggling: Haggling;
  name: string;
  busy: boolean;
  onMove: (move: HaggleMove) => void;
  onDeal: () => void;
  onDone: () => void;
}) {
  const { item, state } = haggling;
  const range = offerRange(state);
  const [offer, setOffer] = useState(() => sliderStart(state));
  const value = Math.min(range.max, Math.max(range.min, offer));
  const open = state.status === "open";
  const callback = state.status === "callback";
  const counter = (amount: number) => {
    onMove({ kind: "offer", amount });
    setOffer(amount);
  };
  return (
    <div class="haggle" aria-live="polite">
      <div class="haggle-item">
        <span class="haggle-emoji" aria-hidden="true">
          {item.emoji}
        </span>
        <span>
          <strong>{item.name}</strong>
          <small>Going rate about {formatRupees(item.price)}</small>
        </span>
        <span class="haggle-ask" title="What he is asking">
          {state.status === "deal" ? formatRupees(state.price ?? state.ask) : formatRupees(state.ask)}
        </span>
      </div>
      <p class={`haggle-line haggle-${state.status}`}>
        <strong>{name}:</strong> {state.line}
      </p>
      {(open || callback) && (
        <p class="haggle-patience" title="His patience">
          Sabr: <span title={`${state.patience} left`}>{patienceCups(state)}</span>
          {state.offer !== null && <span> · Aapne bola {formatRupees(state.offer)}</span>}
        </p>
      )}
      {open && (
        <>
          <fieldset class="haggle-chips" aria-label="Quick offers">
            {offerChoices(state).map((n) => (
              <button key={n} type="button" class="haggle-chip" disabled={busy} onClick={() => counter(n)}>
                {formatRupees(n)}?
              </button>
            ))}
          </fieldset>
          <div class="haggle-slider">
            <input
              type="range"
              min={range.min}
              max={range.max}
              step={range.step}
              value={value}
              aria-label="Your offer"
              onInput={(e) => setOffer(Number(e.currentTarget.value))}
            />
            <button type="button" class="haggle-offer" disabled={busy} onClick={() => counter(value)}>
              Bolo {formatRupees(value)}
            </button>
          </div>
        </>
      )}
      <div class="haggle-actions">
        {(open || callback) && (
          <>
            <button type="button" class="haggle-accept" disabled={busy} onClick={() => onMove({ kind: "accept" })}>
              Theek hai, {formatRupees(state.ask)}
            </button>
            <button type="button" class="haggle-walk" disabled={busy} onClick={() => onMove({ kind: "walk" })}>
              {callback ? "Nahi, rehne do" : "Chalo, rehne do"}
            </button>
          </>
        )}
        {state.status === "deal" && (
          <button type="button" class="haggle-accept" disabled={busy} onClick={onDeal}>
            {busy ? "…" : `Pay ${formatRupees(state.price ?? state.ask)}`}
          </button>
        )}
        {state.status === "gone" && (
          <button type="button" class="haggle-walk" onClick={onDone}>
            Wapas stall pe
          </button>
        )}
      </div>
    </div>
  );
}
