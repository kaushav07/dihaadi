import type { StreetDoor } from "../../shared/world/neighbourhood";

/**
 * Walking through a street exit to the place next door (shared/walks.ts): which door the Player
 * comes in by, and what the signpost says when the server will not let them go.
 */

/** The index of the exit in `doors` that leads back to `from` (a street key), or null. */
export function walkArrivalDoor(doors: readonly StreetDoor[], from: string): number | null {
  const i = doors.findIndex((d) => d.target === "walk" && d.walk === from);
  return i < 0 ? null : i;
}

const REFUSALS: Record<string, string> = {
  in_transit: "Abhi toh raaste mein ho. Pehle pahuncho, phir aage chalna.",
  in_class: "Class chal rahi hai. Bunk karke ghoomne jaoge? Sir ne dekh liya toh?",
  inside_metro: "Fare gate ke andar se paidal? Pehle gate se bahar niklo.",
  not_next_door: "Yeh raasta wahan nahi jaata. Metro le lo, ya auto.",
};

/** The line for a walk the server refused (`error` from POST /api/travel). */
export function walkRefusal(error: string): string {
  return REFUSALS[error] ?? "Aage ka raasta abhi band hai. Thodi der mein try karo.";
}
