import type { WorldDay } from "../../shared/seasons/today";
import { ambienceFor, type Mix, type Spot } from "./ambience";
import { type Cue, festivalCue } from "./festival";

/** Everything that plays in the background at a spot on a day: the ambience mix and any festival cue. */
export function soundscape(
  spot: Spot,
  day: Pick<WorldDay, "hour" | "weather" | "festivals">,
): { mix: Mix; cue: Cue | null } {
  return {
    mix: ambienceFor(spot, day),
    cue: festivalCue(
      day.festivals.map((f) => f.festival.id),
      spot,
    ),
  };
}
