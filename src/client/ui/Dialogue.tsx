import { useEffect, useState } from "preact/hooks";
import type { Bridge } from "../bridge";

/** Milliseconds per typed character. */
const TYPE_MS = 22;
const ADVANCE_KEYS = new Set([" ", "Enter", "e", "E"]);

type Open = { name: string; lines: string[] };

/**
 * The GBA-style box at the bottom of the screen for street chats and signboards. Text types
 * itself out; Space, Enter, E or a tap finishes the page, then moves to the next, then closes.
 */
export function Dialogue({ bridge }: { bridge: Bridge }) {
  const [open, setOpen] = useState<Open | null>(null);
  const [page, setPage] = useState(0);
  const [typed, setTyped] = useState(0);

  useEffect(
    () =>
      bridge.on("dialogue:open", (next) => {
        setOpen(next);
        setPage(0);
        setTyped(0);
      }),
    [bridge],
  );

  const text = open?.lines[page] ?? "";
  const done = typed >= text.length;

  useEffect(() => {
    if (!open || done) return;
    const id = setTimeout(() => setTyped((n) => n + 1), TYPE_MS);
    return () => clearTimeout(id);
  }, [open, done, typed]);

  const advance = () => {
    if (!open) return;
    if (!done) {
      setTyped(text.length);
      return;
    }
    if (page + 1 < open.lines.length) {
      setPage(page + 1);
      setTyped(0);
      return;
    }
    setOpen(null);
    bridge.emit("dialogue:closed", undefined);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (!ADVANCE_KEYS.has(e.key) || e.repeat) return;
      e.preventDefault();
      advance();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!open) return null;
  return (
    <button
      type="button"
      class="dialogue"
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
      onClick={advance}
      aria-live="polite"
    >
      {open.name && <span class="dialogue-name">{open.name}</span>}
      <span class="dialogue-text">{text.slice(0, typed)}</span>
      {done && (
        <span class="dialogue-more" aria-hidden="true">
          ▼
        </span>
      )}
    </button>
  );
}
