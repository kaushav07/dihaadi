import { addGameMinutes } from "../shared/clock";

/**
 * A good mood after something fun (dancing with a baraat): it lasts a few World Clock hours and
 * shows on the HUD. Kept on this device only; it changes nothing on the server.
 */
export type Mood = { label: string; emoji: string; until: number };

const KEY = "dihaadi.mood";

type Store = Pick<Storage, "getItem" | "setItem">;

function store(): Store | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** Cheers the Player up for `hours` World Clock hours from `now`. */
export function cheerUp(label: string, emoji: string, hours: number, now = Date.now(), s = store()): Mood {
  const mood = { label, emoji, until: addGameMinutes(now, hours * 60) };
  s?.setItem(KEY, JSON.stringify(mood));
  return mood;
}

/** The mood now, or null once it has worn off. */
export function moodNow(now = Date.now(), s = store()): Mood | null {
  const raw = s?.getItem(KEY);
  if (!raw) return null;
  try {
    const mood = JSON.parse(raw) as Partial<Mood>;
    if (typeof mood.until !== "number" || typeof mood.label !== "string" || typeof mood.emoji !== "string") return null;
    return mood.until > now ? (mood as Mood) : null;
  } catch {
    return null;
  }
}
