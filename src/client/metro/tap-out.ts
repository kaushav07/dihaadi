import type { MetroState } from "../../shared/metro-trip";

/**
 * What the exit gate's toast says, or null for nothing to say. A token was paid for at the
 * counter, so the gate only takes it back, plus any excess fare from the bank; a card pays the
 * fare at the gate and shows what is left once the Player is out.
 */
export function tapOutLine(r: {
  byToken: boolean;
  charged: number;
  state: Pick<MetroState, "card" | "inside">;
}): string | null {
  if (r.byToken) return r.charged > 0 ? `Token jama · excess fare ₹${r.charged}, bank se` : "Token jama. Safar poora!";
  if (r.charged === 0 && !r.state.card) return null;
  const left = r.state.card && r.state.inside === null ? ` · card ₹${r.state.card.balance}` : "";
  return `Kiraya ₹${r.charged}${left}`;
}
