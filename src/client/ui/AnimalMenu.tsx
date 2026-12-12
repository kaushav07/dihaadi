import { useEffect, useState } from "preact/hooks";
import { ACT_LABELS, ACTS, type Animal, namedFor } from "../../shared/world/animals";
import type { Bridge } from "../bridge";
import "./AutoRide.css";

const FACES: Record<Animal, string> = { dog: "🐕", cow: "🐄", cat: "🐈", pigeon: "🕊️", monkey: "🐒" };

/**
 * Walking up to a street animal: pet it, feed it, shoo it or take its photo for Instaglam.
 * Styled like the auto haggle box. Picking sends `animal:chose` (the street answers with a
 * line); walking away sends `dialogue:closed`. Keys 1-4 pick, Escape leaves.
 */
export function AnimalMenu({ bridge }: { bridge: Bridge }) {
  const [open, setOpen] = useState<{ animal: Animal; name: string } | null>(null);
  useEffect(() => bridge.on("animal:menu", setOpen), [bridge]);

  const acts = open ? ACTS[open.animal] : [];
  const choose = (n: number) => {
    const act = acts[n];
    if (!act) return;
    setOpen(null);
    bridge.emit("animal:chose", { act });
  };
  const leave = () => {
    setOpen(null);
    bridge.emit("dialogue:closed", undefined);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") leave();
      else if (/^[1-9]$/.test(e.key)) choose(Number(e.key) - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!open) return null;
  return (
    <div class="auto-ride animal-menu" role="dialog" aria-label={open.name}>
      <div class="auto-ride-head">
        <span class="auto-ride-face" aria-hidden="true">
          {FACES[open.animal]}
        </span>
        <span class="auto-ride-name">{open.name}</span>
      </div>
      <div class="auto-ride-choices">
        {acts.map((act, i) => (
          <button
            type="button"
            key={act}
            class={act === "photo" ? "auto-choice auto-choice-go" : "auto-choice"}
            style={{ animationDelay: `${i * 50}ms` }}
            onClick={() => choose(i)}
          >
            <span>{namedFor(ACT_LABELS[open.animal][act] ?? "", open.name)}</span>
            <small>{i + 1}</small>
          </button>
        ))}
        <button type="button" class="auto-choice auto-choice-no" onClick={leave}>
          <span>Aage badho</span>
          <small>Esc</small>
        </button>
      </div>
    </div>
  );
}
