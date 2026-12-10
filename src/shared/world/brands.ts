import type { OutletKind } from "../schema/world";

/** Signboard colours for an Outlet's name: background and text, as "#rrggbb". */
export type BrandStyle = { bg: string; fg: string };

/**
 * Colours that make well-known names recognisable on a pixel signboard. Emblems (original
 * pixel art, never a real logo) live in emblems.ts. Keys are lower-case letters and digits; a name matches the longest key it
 * contains, so "Radisson Blu Marina" finds "radisson" and "PVR Plaza" finds "pvr".
 */
const BRANDS: Record<string, BrandStyle> = {
  mcdonalds: { bg: "#da291c", fg: "#ffc72c" },
  starbucks: { bg: "#00704a", fg: "#ffffff" },
  kfc: { bg: "#a3080c", fg: "#ffffff" },
  dominos: { bg: "#006491", fg: "#ffffff" },
  haldirams: { bg: "#c8102e", fg: "#ffd200" },
  cafecoffeeday: { bg: "#b5121b", fg: "#ffffff" },
  tacobell: { bg: "#702082", fg: "#ffffff" },
  burgerking: { bg: "#f5ebdc", fg: "#d62300" },
  subway: { bg: "#008c15", fg: "#ffc600" },
  pizzahut: { bg: "#c8102e", fg: "#ffffff" },
  thirdwave: { bg: "#1b1b1b", fg: "#f2e6d0" },
  bluetokai: { bg: "#1d4f91", fg: "#ffffff" },
  barista: { bg: "#5b2c1e", fg: "#f6e7c8" },
  chilis: { bg: "#e4002b", fg: "#ffffff" },
  bikanervala: { bg: "#f7a600", fg: "#7a1010" },
  wowmomo: { bg: "#ffd400", fg: "#d0021b" },
  social: { bg: "#111111", fg: "#ffd23f" },
  theobroma: { bg: "#3b1f14", fg: "#e8c48a" },
  monginis: { bg: "#e3007e", fg: "#ffffff" },
  sagarratna: { bg: "#0f6b3a", fg: "#ffe08a" },
  saravanabhavan: { bg: "#f6c400", fg: "#7a1010" },
  bata: { bg: "#e2001a", fg: "#ffffff" },
  fabindia: { bg: "#7a3e1d", fg: "#f6e7c8" },
  zara: { bg: "#000000", fg: "#ffffff" },
  karims: { bg: "#2d5a27", fg: "#f6e7c8" },
  wengers: { bg: "#f3e3c3", fg: "#7a1f1f" },
  farzicafe: { bg: "#151515", fg: "#e7b94a" },
  oxfordbookstore: { bg: "#0b3d2e", fg: "#f1d98a" },
  pvr: { bg: "#ffcc00", fg: "#1a1a1a" },
  inox: { bg: "#1a1a6e", fg: "#ffffff" },
  // Hotels: dark, quiet and gold, mostly.
  taj: { bg: "#1b1b1b", fg: "#d4af37" },
  itc: { bg: "#5a1f1f", fg: "#e6c77a" },
  leela: { bg: "#3f2a14", fg: "#e9c46a" },
  lalit: { bg: "#111111", fg: "#c9a55c" },
  oberoi: { bg: "#0d0d0d", fg: "#e6d3a3" },
  radisson: { bg: "#0b2d6b", fg: "#ffffff" },
  lemeridien: { bg: "#2b2b2b", fg: "#f0b323" },
  hyatt: { bg: "#3c2a1e", fg: "#ffffff" },
  marriott: { bg: "#1c1c1c", fg: "#f2f2f2" },
  jwmarriott: { bg: "#1c1c1c", fg: "#c9a55c" },
  novotel: { bg: "#002c5f", fg: "#ffffff" },
  pullman: { bg: "#1a1a1a", fg: "#d9a74a" },
  ibis: { bg: "#e2001a", fg: "#ffffff" },
  lemontree: { bg: "#97c93d", fg: "#1f3d0c" },
  andaz: { bg: "#111111", fg: "#ffffff" },
  thepark: { bg: "#5e2b7e", fg: "#ffffff" },
  roseate: { bg: "#7a1f3d", fg: "#f6e0e7" },
};

/** Colours for Outlets with no entry of their own. */
const KINDS: Record<OutletKind, BrandStyle> = {
  cafe: { bg: "#5b3a29", fg: "#f6e7c8" },
  qsr: { bg: "#d64527", fg: "#fff4d6" },
  restaurant: { bg: "#7a1f1f", fg: "#fbe3b0" },
  bar: { bg: "#1f1a2e", fg: "#f5b0e0" },
  hotel: { bg: "#1f1f1f", fg: "#d4af37" },
  bookstore: { bg: "#23412f", fg: "#f1e7c8" },
  mall: { bg: "#2d3a6b", fg: "#ffffff" },
  cinema: { bg: "#111111", fg: "#ffcc33" },
  sweets: { bg: "#f2a900", fg: "#6b1010" },
  bakery: { bg: "#f6d8b8", fg: "#6b3518" },
  store: { bg: "#3b5b7a", fg: "#ffffff" },
  dhaba: { bg: "#e0742b", fg: "#2a1608" },
};

const KEYS = Object.keys(BRANDS).sort((a, b) => b.length - a.length);

/** Lower-case letters and digits only, and where each word starts in that string. */
function compact(name: string): { text: string; starts: Set<number> } {
  const words = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/'/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const starts = new Set<number>();
  let text = "";
  for (const w of words) {
    starts.add(text.length);
    text += w;
  }
  return { text, starts };
}

/** Whether `key` appears in the name starting at a word, so "itc" is not found in "Kitchen". */
function hasKey(c: { text: string; starts: Set<number> }, key: string): boolean {
  for (let at = c.text.indexOf(key); at >= 0; at = c.text.indexOf(key, at + 1)) if (c.starts.has(at)) return true;
  return false;
}

/**
 * The key in `keys` that a name contains (starting at a word), longest first, or undefined.
 * Keys are lower-case letters and digits, like "cafecoffeeday".
 */
export function matchBrandKey(name: string, keys: readonly string[]): string | undefined {
  const c = compact(name);
  return [...keys].sort((a, b) => b.length - a.length).find((k) => hasKey(c, k));
}

/** The signboard colours for an Outlet: its brand's when known, else its kind's. */
export function brandStyle(name: string, kind: OutletKind): BrandStyle {
  const key = matchBrandKey(name, KEYS);
  return (key ? BRANDS[key] : undefined) ?? KINDS[kind];
}
