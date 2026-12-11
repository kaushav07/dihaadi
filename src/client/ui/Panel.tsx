import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";

/** A titled box over the game canvas with a close button. */
export function Panel(props: { title: string; onClose: () => void; children?: ComponentChildren }) {
  const { onClose } = props;
  // Escape closes the panel, like the phone and every other sheet.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div class="panel" role="dialog" aria-label={props.title}>
      <header class="panel-header">
        <h2>{props.title}</h2>
        <button type="button" class="panel-close" aria-label="Close" onClick={props.onClose}>
          ×
        </button>
      </header>
      <div class="panel-body">{props.children}</div>
    </div>
  );
}
