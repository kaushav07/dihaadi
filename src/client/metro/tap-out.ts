import type { MetroState } from "../../shared/metro-trip";

/**
 * What the exit gate's toast says, or null for nothing to say. A token or a Namo Bharat QR was
 * paid for at the counter, so the gate only takes it back, plus any excess fare from the bank; a
 * card pays the fare at the gate and shows what is left once the Player is out.
 */
export function tapOutLine(r: {
  /** What the Player came in on (unknown: treated as a card, the gate charging it). */
  media: "card" | "token" | "qr" | undefined;
  charged: number;
  state: Pick<MetroState, "card" | "inside">;
}): string | null {
  if (r.media === "token" || r.media === "qr") {
    const done = r.media === "qr" ? "QR scan hua" : "Token jama";
    return r.charged > 0 ? `${done} · excess fare ₹${r.charged}, bank se` : `${done}. Safar poora!`;
  }
  if (r.charged === 0 && !r.state.card) return null;
  const left = r.state.card && r.state.inside === null ? ` · card ₹${r.state.card.balance}` : "";
  return `Kiraya ₹${r.charged}${left}`;
}
