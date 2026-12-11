import { useEffect, useRef, useState } from "preact/hooks";
import {
  KITE_RIVALS,
  type KiteState,
  kiteDone,
  kiteScore,
  pullKite,
  rivalX,
  startKite,
  tickKite,
} from "../../../../shared/quests/games";
import { Result } from "./Result";
import type { GameProps } from "./types";

/** Rival kites sweep across the sky. Pull your string just as one crosses it to cut it. */
export function KitePatang({ seed, finish, pass }: GameProps & { pass: number }) {
  const game = useRef<KiteState>(startKite(seed));
  const [, render] = useState(0);
  const [note, setNote] = useState("");
  const done = kiteDone(game.current);

  useEffect(() => {
    if (done) return;
    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      game.current = tickKite(game.current, Math.min(0.1, (now - last) / 1000));
      last = now;
      render((n) => n + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [done]);

  function pull() {
    if (kiteDone(game.current)) return;
    const before = game.current;
    game.current = pullKite(before);
    setNote(game.current.cut > before.cut ? "Wo kaata!" : "Dheel mat do, sahi time pe kheencho.");
    render((n) => n + 1);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      pull();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const s = game.current;
  const rival = s.rivals[s.current];
  const score = kiteScore(s);
  return (
    <div class="qg qg-kite">
      <div class="qg-bar">
        <span>
          ✂️ {s.cut}/{KITE_RIVALS}
        </span>
        <span>🧵 dheel {s.slack}</span>
      </div>
      <div class="qg-sky">
        {rival && (
          <>
            <span class="qg-zone" style={{ width: `${rival.zone * 200}%` }} />
            <span
              class="qg-rival"
              style={{ left: `${rivalX(rival, s.t) * 100}%`, top: `${rival.height * 100}%` }}
              aria-hidden="true"
            >
              🪁
            </span>
          </>
        )}
        <span class="qg-mine" aria-hidden="true">
          🪁
        </span>
      </div>
      <button type="button" class="qg-btn qg-btn-go qg-pull" onClick={pull} disabled={done}>
        Kheencho! <kbd>Space</kbd>
      </button>
      <p class="qg-hint">{note || "Jab wo beech ki patti se guzre, tab kheencho."}</p>
      {done && <Result score={score} pass={pass} note={`${s.cut} patang kaati.`} onDone={() => finish(score)} />}
    </div>
  );
}
