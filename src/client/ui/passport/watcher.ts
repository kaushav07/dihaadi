import { useEffect } from "preact/hooks";
import { sfx } from "../../audio";
import type { Bridge } from "../../bridge";
import { checkPassport, type FreshStamp } from "../../net/passport";
import { toast } from "../../toasts";

/** How often the game asks whether a stamp was earned while nothing else happened. */
export const CHECK_EVERY_MS = 90_000;
/** After something that may earn a stamp (arriving, eating), ask this much later. */
export const CHECK_AFTER_MS = 4_000;
/** At most this many stamp toasts at once; the rest are summed up. */
const MAX_TOASTS = 2;

/** The toast lines for stamps just earned: one each, then "+N more" if there are many. */
export function stampToasts(fresh: readonly FreshStamp[]): string[] {
  const lines = fresh.slice(0, MAX_TOASTS).map((s) => `Passport stamp: ${s.name}!`);
  const rest = fresh.length - MAX_TOASTS;
  if (rest > 0) lines.push(`Aur ${rest} naye stamps! Passport kholo.`);
  return lines;
}

/** Toasts new stamps with a soft chime. */
export function announceStamps(fresh: readonly FreshStamp[]): void {
  if (fresh.length === 0) return;
  for (const line of stampToasts(fresh)) toast(line, "gold", "🛂");
  sfx("stamp");
}

/**
 * Asks the server for newly earned Delhi Passport stamps now and then, and soon after anything
 * that may earn one (arriving somewhere, eating, money or the Life changing), and announces them.
 */
export function usePassportWatcher(bridge: Bridge): void {
  useEffect(() => {
    let alive = true;
    let soon: ReturnType<typeof setTimeout> | null = null;
    const check = () => {
      soon = null;
      void checkPassport()
        .then((fresh) => alive && announceStamps(fresh))
        .catch(() => {});
    };
    const later = () => {
      if (soon) clearTimeout(soon);
      soon = setTimeout(check, CHECK_AFTER_MS);
    };
    const first = setTimeout(check, CHECK_AFTER_MS);
    const every = setInterval(check, CHECK_EVERY_MS);
    const offs = [
      bridge.on("world:entered", later),
      bridge.on("eat:start", later),
      bridge.on("life:changed", later),
      bridge.on("office:entered", later),
    ];
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(every);
      if (soon) clearTimeout(soon);
      for (const off of offs) off();
    };
  }, [bridge]);
}
