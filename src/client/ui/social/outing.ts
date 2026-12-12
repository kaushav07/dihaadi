import { EMBLEM_ORDER } from "../../../shared/world/emblems";

/** Emblem frames are 16px squares, 8 to a row of emblems.png (scripts/placeholder-emblems.mjs). */
const EMBLEM_PX = 16;
const EMBLEM_COLUMNS = 8;

/**
 * CSS for showing one emblem from emblems.png at `scale`, as a sprite: the sheet scaled up and
 * shifted so the emblem's frame shows. Lengths are strings with units (Preact adds no px).
 * Null for an unknown emblem.
 */
export function emblemStyle(
  id: string,
  scale = 2,
): { width: string; height: string; backgroundSize: string; backgroundPosition: string } | null {
  const frame = EMBLEM_ORDER.indexOf(id);
  if (frame < 0) return null;
  const size = EMBLEM_PX * scale;
  const rows = Math.ceil(EMBLEM_ORDER.length / EMBLEM_COLUMNS);
  const col = frame % EMBLEM_COLUMNS;
  const row = Math.floor(frame / EMBLEM_COLUMNS);
  return {
    width: `${size}px`,
    height: `${size}px`,
    backgroundSize: `${EMBLEM_COLUMNS * size}px ${rows * size}px`,
    backgroundPosition: `-${col * size}px -${row * size}px`,
  };
}

/** Who says a scene line, as the box labels it: the friend by name, the Player as "Aap", the place unlabelled. */
export function speakerLabel(who: "friend" | "you" | "place", friendName: string): string | null {
  if (who === "friend") return friendName;
  if (who === "you") return "Aap";
  return null;
}
