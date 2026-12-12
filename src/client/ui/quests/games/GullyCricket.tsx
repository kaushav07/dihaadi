import { useEffect, useRef, useState } from "preact/hooks";
import {
  ballProgress,
  GULLY_BALLS,
  GULLY_WICKETS,
  type GullyState,
  gullyDone,
  gullyScore,
  SWEET_SPOT,
  startGully,
  swingGully,
  tickGully,
} from "../../../../shared/cricket/gully";
import { Result } from "./Result";
import type { GameProps } from "./types";

/**
 * Gully cricket: two overs in the lane. The ball runs down the pitch; swing as it reaches the
 * bat (the white band). Over the roofs is out, and so is one tip one hand.
 */
export function GullyCricket({ seed, finish, pass }: GameProps & { pass: number }) {
  const game = useRef<GullyState>(startGully(seed));
  const [, render] = useState(0);
  const [note, setNote] = useState("");
  const done = gullyDone(game.current);

  useEffect(() => {
    if (done) return;
    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      const before = game.current;
      game.current = tickGully(before, Math.min(0.1, (now - last) / 1000));
      last = now;
      if (game.current.log.length > before.log.length) setNote(game.current.log.at(-1)?.line ?? "");
      render((n) => n + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [done]);

  function swing() {
    const before = game.current;
    game.current = swingGully(before);
    if (game.current.log.length > before.log.length) setNote(game.current.log.at(-1)?.line ?? "");
    render((n) => n + 1);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      swing();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const s = game.current;
  const p = ballProgress(s);
  const ball = s.balls[s.i];
  return (
    <div class="qg qg-gully">
      <div class="qg-bar">
        <span>
          🏏 {s.runs}/{s.wickets}
        </span>
        <span>
          Ball {Math.min(s.i + 1, GULLY_BALLS)}/{GULLY_BALLS}
        </span>
        <span>Wickets left {GULLY_WICKETS - s.wickets}</span>
      </div>
      <div class="qg-pitch" aria-hidden="true">
        <span class="qg-sweet" style={{ top: `${SWEET_SPOT * 100}%` }} />
        {!done && p >= 0 && (
          <span class="qg-ball" style={{ top: `${Math.min(1.05, p) * 100}%` }}>
            🎾
          </span>
        )}
        <span class="qg-bowler">{p < 0 && ball ? `${ball.bowler} bhaag ke aa raha hai…` : ""}</span>
        <span class="qg-bat">🧍🏏</span>
      </div>
      <button type="button" class="qg-btn qg-btn-go qg-pull" onClick={swing} disabled={done}>
        Maaro! <kbd>Space</kbd>
      </button>
      <p class="qg-hint">{note || "Ball safed patti pe aaye, tab maaro. Upar gaya toh out!"}</p>
      {done && (
        <Result
          score={gullyScore(s)}
          pass={pass}
          note={`${s.runs} run, ${s.wickets} out. ${s.wickets >= GULLY_WICKETS ? "Ab fielding karo." : "Shaam ho gayi, mummy bula rahi hai."}`}
          onDone={() => finish(gullyScore(s))}
        />
      )}
    </div>
  );
}
