import { locationIdSchema } from "./protocol";

function slug(s: string): string {
  return s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

const MAX = 64;

/**
 * A presence location id for a room inside a place (`shop`, mall id, shop name...): kebab-case and
 * at most 64 characters, so the Worker accepts it. Too long, it is cut and a hash of the whole
 * keeps rooms apart. Everyone in the same room gets the same id.
 */
export function roomLocationId(...parts: string[]): string {
  const full = parts.map(slug).filter(Boolean).join("-") || "room";
  if (full.length <= MAX && locationIdSchema.safeParse(full).success) return full;
  const tail = hash(full);
  const head = full.slice(0, MAX - tail.length - 1).replace(/-+$/, "");
  return `${head}-${tail}`;
}

/** A shop inside a mall. */
export const mallShopLocationId = (mallId: string, shopName: string) => roomLocationId("shop", mallId, shopName);

/** A cinema audi for one show, so only that show's audience is in it. */
export const hallLocationId = (mallId: string, showId: string) => roomLocationId("hall", mallId, showId);
