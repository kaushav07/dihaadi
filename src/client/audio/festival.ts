import type { FestivalId } from "../../shared/seasons/festivals";
import type { Spot } from "./ambience";

/**
 * A festival's music, synthesised: Diwali's bells and phuljhari crackle (no bombs), Holi's dhol,
 * a garba rhythm through Navratri and Dussehra, chimes for Christmas and New Year.
 */
export type Cue = "bells" | "dhol" | "garba" | "chimes";

/** Most important first: on a day with two, the first one listed plays. */
const CUES: [FestivalId, Cue][] = [
  ["diwali", "bells"],
  ["holi", "dhol"],
  ["navratri", "garba"],
  ["dussehra", "garba"],
  ["durga-puja", "garba"],
  ["christmas", "chimes"],
  ["new-year", "chimes"],
  ["bhai-dooj", "bells"],
  ["lohri", "dhol"],
];

/** Where the festival is heard: outside, at the mall, and at Home (not at work or in the metro). */
const HEARD = new Set<Spot>(["street", "busy-street", "market", "park", "landmark", "mall", "home"]);

export function festivalCue(festivals: readonly FestivalId[], spot: Spot): Cue | null {
  if (!HEARD.has(spot)) return null;
  for (const [id, cue] of CUES) if (festivals.includes(id)) return cue;
  return null;
}
