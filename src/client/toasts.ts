/** Short messages that drop in from the top, stack three deep and leave on their own. */

export type ToastTone = "gold" | "green" | "pink" | "blue";
export type Toast = { id: number; text: string; tone: ToastTone; icon: string };

/** How many toasts are on screen at once; older ones are pushed out. */
export const MAX_TOASTS = 3;
/** How long a toast stays before it slides away. */
export const TOAST_MS = 2600;

type Listener = (toasts: Toast[]) => void;

let nextId = 1;
let toasts: Toast[] = [];
const listeners = new Set<Listener>();

function publish() {
  for (const l of listeners) l(toasts);
}

/** Newest first, capped at MAX_TOASTS. */
export function addToast(list: Toast[], toast: Toast): Toast[] {
  return [toast, ...list].slice(0, MAX_TOASTS);
}

export function toast(text: string, tone: ToastTone = "gold", icon = "!"): void {
  const t = { id: nextId++, text, tone, icon };
  toasts = addToast(toasts, t);
  publish();
  setTimeout(() => dismissToast(t.id), TOAST_MS);
}

export function dismissToast(id: number): void {
  const next = toasts.filter((t) => t.id !== id);
  if (next.length === toasts.length) return;
  toasts = next;
  publish();
}

export function onToasts(listener: Listener): () => void {
  listeners.add(listener);
  listener(toasts);
  return () => {
    listeners.delete(listener);
  };
}
