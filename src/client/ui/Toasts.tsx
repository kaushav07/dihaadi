import { useEffect, useState } from "preact/hooks";
import { dismissToast, onToasts, type Toast } from "../toasts";

/** The toast stack at the top of the screen. Tap one to dismiss it early. */
export function Toasts() {
  const [list, setList] = useState<Toast[]>([]);
  useEffect(() => onToasts(setList), []);
  return (
    <div class="toasts" aria-live="polite">
      {list.map((t) => (
        <button type="button" key={t.id} class={`toast toast-${t.tone}`} onClick={() => dismissToast(t.id)}>
          <i aria-hidden="true">{t.icon}</i>
          {t.text}
        </button>
      ))}
    </div>
  );
}
