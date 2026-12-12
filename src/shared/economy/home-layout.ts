import type { HousingKind } from "./housing";

/**
 * What the Home room has in it, by where the Player lives and what they own. Positions are
 * tiles relative to the room's bed object (top-left of the room's floor), and never on the
 * walkway from the spawn to the door or on the bed and laptop. Pure; tile ids 384-397.
 */
export const HOME_TILES = {
  inverter: 384,
  ro: 385,
  cooler: 386,
  waterCans: 387,
  bunkTop: 388,
  bunkBottom: 389,
  stove: 390,
  sink: 391,
  sofaLeft: 392,
  sofaRight: 393,
  messTable: 394,
  studyDesk: 395,
  agreement: 396,
  shoeRack: 397,
} as const;

export type Placed = { id: number; dx: number; dy: number };

export function homeFurniture(
  kind: HousingKind | null,
  owned: { inverter: boolean; ro: boolean },
  summer: boolean,
): Placed[] {
  const t = HOME_TILES;
  const out: Placed[] = [];
  if (kind === "pg") {
    out.push({ id: t.bunkTop, dx: 9, dy: 0 }, { id: t.bunkBottom, dx: 9, dy: 1 });
    out.push({ id: t.messTable, dx: 3, dy: 0 }, { id: t.studyDesk, dx: 1, dy: 3 });
  }
  if (kind === "1rk" || kind === "2bhk-share" || kind === "3bhk-share") {
    out.push({ id: t.stove, dx: 3, dy: 0 }, { id: t.sink, dx: 4, dy: 0 });
    out.push({ id: t.agreement, dx: 2, dy: 0 }, { id: t.shoeRack, dx: 0, dy: 6 });
    if (!owned.ro) out.push({ id: t.waterCans, dx: 9, dy: 1 });
    if (summer) out.push({ id: t.cooler, dx: 9, dy: 3 });
  }
  if (kind === "2bhk-share" || kind === "3bhk-share")
    out.push({ id: t.sofaLeft, dx: 6, dy: 5 }, { id: t.sofaRight, dx: 7, dy: 5 });
  if (owned.ro) out.push({ id: t.ro, dx: 6, dy: 0 });
  if (owned.inverter) out.push({ id: t.inverter, dx: 9, dy: 6 });
  return out;
}
