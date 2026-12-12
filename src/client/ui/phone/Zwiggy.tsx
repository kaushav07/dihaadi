import { useEffect, useState } from "preact/hooks";
import type { ZwiggyItem } from "../../../shared/schema/phone";
import { ZWIGGY_PREFIX } from "../../../shared/shop";
import { isDelivered, zwiggyItem, zwiggyMenu } from "../../../shared/zwiggy";
import type { Bridge } from "../../bridge";
import { refreshEconomy } from "../../economy-state";
import { burst, formatRupees } from "../../juice";
import { eatFromBag, type FoodOrderView, fetchFoodOrder, orderFood, type PayVia } from "../../net/api";
import { refreshShop, setNeeds, useShop } from "../../shop-state";
import { toast } from "../../toasts";
import { PayChoice, useCardAvailable } from "../PayChoice";
import { phoneTime } from "./Phone";
import "./Zwiggy.css";

const ERRORS: Record<string, string> = {
  insufficient_funds: "Payment failed. Bank balance said 'lol'.",
  no_card: "No Udhaar card yet. Apply in PhonePaisa.",
  over_limit: "Card limit khatam. Try UPI.",
  try_again: "Payment gateway is buffering. Try again.",
  order_on_the_way: "One order at a time. The rider has only two hands (one is on the phone).",
  bag_full: "Your Jhola is full. Eat something (or throw out that old Parle-G) and order again.",
};

/** How far along the delivery is, 0 to 1. */
export function deliveryProgress(order: { orderedAt: number; deliversAt: number }, now: number): number {
  return Math.min(1, Math.max(0, (now - order.orderedAt) / Math.max(1, order.deliversAt - order.orderedAt)));
}

function Tracking({ view, now, onEat }: { view: FoodOrderView; now: number; onEat: (() => void) | null }) {
  const order = view.order;
  if (!order) return null;
  const item = zwiggyItem(order.itemId);
  const done = isDelivered(order, now);
  const lines = done ? zwiggyMenu.deliveredLines : zwiggyMenu.riderLines;
  const line = lines[Math.floor(now / 6000) % lines.length];
  const progress = deliveryProgress(order, now);
  return (
    <section class={done ? "zw-track zw-done" : "zw-track"} aria-live="polite">
      <div class="zw-track-top">
        <span class="zw-track-emoji" aria-hidden="true">
          {done ? "🎉" : "🛵"}
        </span>
        <span>
          <strong>{done ? "Delivered" : "On the way"}</strong>
          <small>
            {item?.name ?? order.itemId} · {done ? "arrived" : `ETA ${phoneTime(order.deliversAt)}`}
          </small>
        </span>
      </div>
      {!done && (
        <div class="zw-road" aria-hidden="true">
          <span class="zw-rider" style={{ left: `${Math.min(88, progress * 100)}%` }}>
            🛵
          </span>
          <span class="zw-home">🏠</span>
        </div>
      )}
      <p class="zw-line">{line}</p>
      {done && onEat && (
        <button type="button" class="zw-pay zw-eat" onClick={onEat}>
          Khao abhi (eat now)
        </button>
      )}
    </section>
  );
}

/**
 * Zwiggy: pick a dish, pay (the server charges the menu price), then watch the rider be
 * "2 km away" until the World Clock reaches the delivery time. One order at a time.
 */
export function Zwiggy({ bridge }: { bridge: Bridge }) {
  const [view, setView] = useState<FoodOrderView | null>(null);
  const [picked, setPicked] = useState<ZwiggyItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    void fetchFoodOrder().then(setView);
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const order = view?.order ?? null;
  const onTheWay = order !== null && !isDelivered(order, now);
  const shop = useShop();
  const inBag = order
    ? shop?.bag.find((i) => i.itemId === ZWIGGY_PREFIX + order.itemId && i.availableAt <= Math.max(shop.now, now))
    : undefined;

  async function eatIt() {
    if (!inBag) return;
    const result = await eatFromBag(inBag.itemId);
    if (!result.ok) {
      toast("Not here yet. The rider is 'just 2 minutes away'.", "pink", "🛵");
      return;
    }
    setNeeds(result.needs);
    bridge.emit("eat:start", { emoji: result.item.emoji, minutes: result.item.minutes });
    toast(`Ate ${result.item.name}. Bhookh +${result.item.bhookh}.`, "green", result.item.emoji);
    void refreshShop();
  }

  // Tell the Player when it arrives while the app is open.
  const [wasOnTheWay, setWasOnTheWay] = useState(false);
  useEffect(() => {
    if (wasOnTheWay && !onTheWay) toast("Zwiggy: your order has arrived!", "green", "🛵");
    setWasOnTheWay(onTheWay);
  }, [onTheWay]);

  const [via, setVia] = useState<PayVia>("upi");
  const cardAvailable = useCardAvailable();

  async function pay(item: ZwiggyItem, el: HTMLElement) {
    setBusy(true);
    setError(null);
    try {
      const result = await orderFood(item.id, via);
      if (!result.ok) {
        setError(ERRORS[result.error] ?? `Order failed (${result.error}).`);
        return;
      }
      if (via === "card") void refreshEconomy();
      burst(el, 14);
      setView(result);
      setPicked(null);
      void refreshShop();
      bridge.emit("life:changed", undefined);
      toast(`Order placed: ${item.name}`, "gold", "🍽️");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="zw">
      <div class="zw-banner">
        <strong>Delivering to: wherever you are, eventually</strong>
        <small>Free delivery on orders above ₹9,999</small>
      </div>
      {view && <Tracking view={view} now={now} onEat={inBag ? () => void eatIt() : null} />}
      {picked ? (
        <section class="zw-checkout">
          <span class="zw-dish-emoji" aria-hidden="true">
            {picked.emoji}
          </span>
          <h3>{picked.name}</h3>
          <p>{picked.outlet}</p>
          <table>
            <tbody>
              <tr>
                <td>Item total</td>
                <td>{formatRupees(picked.price)}</td>
              </tr>
              <tr>
                <td>Delivery fee</td>
                <td>
                  <s>₹40</s> ₹0
                </td>
              </tr>
              <tr>
                <td>Platform fee (for existing)</td>
                <td>
                  <s>₹10</s> ₹0
                </td>
              </tr>
              <tr class="zw-total">
                <td>To pay</td>
                <td>{formatRupees(picked.price)}</td>
              </tr>
            </tbody>
          </table>
          <PayChoice via={via} onChange={setVia} cardAvailable={cardAvailable} />
          {error && <p class="zw-error">{error}</p>}
          <div class="zw-checkout-actions">
            <button type="button" class="zw-back" onClick={() => setPicked(null)}>
              Back
            </button>
            <button
              type="button"
              class="zw-pay"
              disabled={busy || onTheWay}
              onClick={(e) => void pay(picked, e.currentTarget)}
            >
              {busy ? "Paying…" : `Pay ${formatRupees(picked.price)}`}
            </button>
          </div>
          {onTheWay && <p class="zw-error">{ERRORS.order_on_the_way}</p>}
        </section>
      ) : (
        <ul class="zw-menu">
          {zwiggyMenu.items.map((item, i) => (
            <li key={item.id} style={{ animationDelay: `${i * 50}ms` }}>
              <button type="button" class="zw-dish" onClick={() => setPicked(item)}>
                <span class="zw-dish-emoji" aria-hidden="true">
                  {item.emoji}
                </span>
                <span class="zw-dish-text">
                  <strong>{item.name}</strong>
                  <small>
                    {item.outlet} · {item.minutes} min
                  </small>
                  <em>{item.tag}</em>
                </span>
                <span class="zw-price">{formatRupees(item.price)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
