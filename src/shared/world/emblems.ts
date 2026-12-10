import data from "../../../data/world/emblems.json";
import type { OutletKind } from "../schema/world";
import { matchBrandKey } from "./brands";

/**
 * Brand emblems: original 16x16 pixel badges that evoke a chain (yellow arches on red, a
 * domino tile...), never a copy of a real logo. Frames in emblems.png follow
 * data/world/emblems.json: brands, then the parody Companies, then one icon per Outlet kind.
 */
export const EMBLEM_IDS = data;

/** Every emblem id in frame order. */
export const EMBLEM_ORDER: readonly string[] = [...data.brands, ...data.companies, ...data.kinds];

function frameOf(id: string): number {
  const frame = EMBLEM_ORDER.indexOf(id);
  if (frame < 0) throw new Error(`No emblem "${id}"`);
  return frame;
}

/** The brand an Outlet's name belongs to ("McDonald's Connaught Place" is "mcdonalds"), if it has an emblem. */
export function emblemBrand(name: string): string | undefined {
  return matchBrandKey(name, data.brands);
}

/** The emblem frame for an Outlet: its brand's when known, else its kind's icon. */
export function outletEmblem(name: string, kind: OutletKind): number {
  return frameOf(emblemBrand(name) ?? kind);
}

/** The emblem frame for a parody Company by id, or undefined for a tower with no Company. */
export function companyEmblem(companyId: string | undefined): number | undefined {
  return companyId && data.companies.includes(companyId) ? frameOf(companyId) : undefined;
}
