import { useState } from "preact/hooks";
import { catalog, shopItem, ZEPTOH, zeptohTotal } from "../../../shared/shop";
import type { Bridge } from "../../bridge";
import { refreshEconomy } from "../../economy-state";
import { burst, formatRupees } from "../../juice";
import { orderZeptoh, type PayVia } from "../../net/api";
import { refreshShop, useShop } from "../../shop-state";
import { toast } from "../../toasts";
import { PayChoice, useCardAvailable } from "../PayChoice";
import { phoneTime } from "./Phone";
import "./Zeptoh.css";

const ERRORS: Record<string, string> = {
  insufficient_funds: "Payment failed. Try 'Pay Later'. (There is no Pay Later.)",
  bag_full: "Your jhola is full. Eat something first.",
  no_card: "No Udhaar card yet. Apply in PhonePaisa.",
  over_limit: "Card limit khatam. Try UPI.",
  try_again: "Payment stuck at 'processing'. Try again.",
  basket_too_big: `Max ${ZEPTOH.maxItems} items. The rider has one bag and a dream.`,
};

/**
 * Zeptoh, groceries in "10 minutes": milk, bread, Maggi and the rest, with a handling fee and
 * a delivery fee under ₹199. Orders land in the Jhola when the rider arrives.
 */
export function Zeptoh({ bridge }: { bridge: Bridge }) {
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [via, setVia] = useState<PayVia>("upi");
  const cardAvailable = useCardAvailable();
  const shop = useShop();
  const lines = Object.entries(basket)
    .filter(([, qty]) => qty > 0)
    .map(([itemId, qty]) => ({ itemId, qty }));
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const itemsTotal = lines.reduce((n, l) => n + (shopItem(l.itemId)?.price ?? 0) * l.qty, 0);
  const total = lines.length > 0 ? zeptohTotal(lines) : null;
  const coming = shop?.bag.filter((i) => i.source === "zeptoh" && i.availableAt > shop.now) ?? [];

  const add = (id: string, by: number) =>
    setBasket((b) => ({ ...b, [id]: Math.max(0, Math.min(ZEPTOH.maxItems, (b[id] ?? 0) + by)) }));

  async function order(el: HTMLElement) {
    setBusy(true);
    setError(null);
    try {
      const result = await orderZeptoh(lines, via);
      if (!result.ok) {
        setError(ERRORS[result.error] ?? `Order failed (${result.error}).`);
        return;
      }
      if (via === "card") void refreshEconomy();
      burst(el, 14);
      setBasket({});
      bridge.emit("life:changed", undefined);
      toast(`Zeptoh: arriving in ${result.minutes} min (rider is doing 60 in a 30).`, "gold", "🛒");
      void refreshShop();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="zp">
      <div class="zp-banner">
        <strong>⚡ {ZEPTOH.minutes} minutes</strong>
        <small>Delivery in {ZEPTOH.minutes} min* · *minutes are a social construct</small>
      </div>
      {coming.length > 0 && (
        <p class="zp-coming">
          🛵 {coming.length} item{coming.length > 1 ? "s" : ""} on the way · ETA{" "}
          {phoneTime(Math.max(...coming.map((i) => i.availableAt)))}
        </p>
      )}
      <ul class="zp-grid">
        {catalog.zeptoh.map((id) => {
          const item = shopItem(id);
          if (!item) return null;
          const qty = basket[id] ?? 0;
          return (
            <li key={id} class="zp-tile">
              <span class="zp-emoji" aria-hidden="true">
                {item.emoji}
              </span>
              <span class="zp-name">{item.name}</span>
              <span class="zp-price">{formatRupees(item.price)}</span>
              {qty === 0 ? (
                <button type="button" class="zp-add" onClick={() => add(id, 1)} disabled={count >= ZEPTOH.maxItems}>
                  ADD
                </button>
              ) : (
                <span class="zp-qty">
                  <button type="button" onClick={() => add(id, -1)} aria-label={`One less ${item.name}`}>
                    −
                  </button>
                  {qty}
                  <button
                    type="button"
                    onClick={() => add(id, 1)}
                    disabled={count >= ZEPTOH.maxItems}
                    aria-label={`One more ${item.name}`}
                  >
                    +
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {total !== null && (
        <section class="zp-cart">
          <div>
            <span>
              Items ({count}) {formatRupees(itemsTotal)} + handling ₹{ZEPTOH.handlingFee}
              {itemsTotal < ZEPTOH.freeDeliveryOver ? ` + delivery ₹${ZEPTOH.deliveryFee}` : " + free delivery"}
            </span>
            {itemsTotal < ZEPTOH.freeDeliveryOver && (
              <small>Add {formatRupees(ZEPTOH.freeDeliveryOver - itemsTotal)} more for free delivery!</small>
            )}
          </div>
          <PayChoice via={via} onChange={setVia} cardAvailable={cardAvailable} />
          {error && <p class="zp-error">{error}</p>}
          <button type="button" class="zp-pay" disabled={busy} onClick={(e) => void order(e.currentTarget)}>
            {busy ? "Placing…" : `Pay ${formatRupees(total)}`}
          </button>
        </section>
      )}
    </div>
  );
}
