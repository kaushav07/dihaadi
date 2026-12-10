/**
 * The cities the Player has been to, for the fog over the rest of the map. The server keeps no
 * visit history, so this lives in the browser's localStorage. Storage can be missing or throw
 * (private windows, blocked site data), so every read and write is guarded and the map simply
 * forgets when it cannot remember.
 */
export const VISITED_KEY = "dihaadi.map.visitedCities";

type Store = Pick<Storage, "getItem" | "setItem">;

function store(): Store | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadVisited(s: Store | null = store()): Set<string> {
  try {
    const raw = s?.getItem(VISITED_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/** Adds cities to the visited set and saves it; returns the cities that were new. */
export function markVisited(cities: (string | null)[], s: Store | null = store()): string[] {
  const visited = loadVisited(s);
  const fresh = [...new Set(cities)].filter((c): c is string => !!c && !visited.has(c));
  if (fresh.length === 0) return [];
  for (const c of fresh) visited.add(c);
  try {
    s?.setItem(VISITED_KEY, JSON.stringify([...visited]));
  } catch {
    // Not remembered this time; the fog comes back next visit.
  }
  return fresh;
}
