import type { ComponentChildren } from "preact";

/** A titled box over the game canvas with a close button. */
export function Panel(props: { title: string; onClose: () => void; children?: ComponentChildren }) {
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
