import { useEconomy } from "../economy-state";
import { formatRupees } from "../juice";
import type { PayVia } from "../net/api";
import "./PayChoice.css";

/** What the Udhaar card can still pay for, or null without a card. */
export function useCardAvailable(): number | null {
  const view = useEconomy();
  return view?.card ? view.card.available : null;
}

/** Whether the chosen way of paying covers `price`. */
export function canPay(via: PayVia, price: number, balance: number, cardAvailable: number | null): boolean {
  return via === "card" ? cardAvailable !== null && cardAvailable >= price : balance >= price;
}

/**
 * UPI from the bank or the Udhaar card, at any counter. Shown only to a Player who holds the
 * card; the server checks the limit again when paying.
 */
export function PayChoice({
  via,
  onChange,
  cardAvailable,
}: {
  via: PayVia;
  onChange: (via: PayVia) => void;
  cardAvailable: number | null;
}) {
  if (cardAvailable === null) return null;
  return (
    <fieldset class="pay-choice" aria-label="Pay with">
      <button type="button" aria-pressed={via === "upi"} onClick={() => onChange("upi")}>
        📱 UPI
      </button>
      <button type="button" aria-pressed={via === "card"} onClick={() => onChange("card")}>
        💳 Card · {formatRupees(cardAvailable)} left
      </button>
    </fieldset>
  );
}
