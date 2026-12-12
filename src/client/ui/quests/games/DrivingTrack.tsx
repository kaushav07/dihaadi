import { useEffect, useRef, useState } from "preact/hooks";
import { startTrack, steer, type TrackState, tickTrack, trackDone, trackScore, wanted } from "../../../../shared/rto";
import type { VehicleKind } from "../../../../shared/vehicle";
import { Result } from "./Result";
import type { GameProps } from "./types";

const LANES = [-1, 0, 1] as const;

/**
 * The RTO's track test: the inspector calls each turn of the 8 (or the parking), and the
 * Player steers into the lane before the beat ends. Two faults are forgiven, three are not.
 */
export function DrivingTrack({ seed, finish, pass, kind }: GameProps & { pass: number; kind: VehicleKind }) {
  const game = useRef<TrackState>(startTrack(kind, seed));
  const [, render] = useState(0);
  const done = trackDone(game.current);

  useEffect(() => {
    if (done) return;
    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      game.current = tickTrack(game.current, Math.min(0.1, (now - last) / 1000));
      last = now;
      render((n) => n + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [done]);

  const go = (dir: -1 | 1) => {
    game.current = steer(game.current, dir);
    render((n) => n + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "a") go(-1);
      else if (e.key === "ArrowRight" || e.key === "d") go(1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const s = game.current;
  const want = done ? 0 : wanted(s);
  const vehicle = kind === "two-wheeler" ? "🛵" : "🚗";
  return (
    <div class="qg qg-track">
      <div class="qg-bar">
        <span>{s.course.title}</span>
        <span>
          Turn {Math.min(s.i + 1, s.course.path.length)}/{s.course.path.length}
        </span>
        <span>
          ❌ {s.faults}/{s.course.maxFaults}
        </span>
      </div>
      <div class="qg-lanes">
        {LANES.map((l) => (
          <span key={l} class={l === want && !done ? "qg-lane qg-lane-want" : "qg-lane"}>
            {l === s.lane ? vehicle : l === want && !done ? "🚩" : "🔶"}
          </span>
        ))}
      </div>
      <p class="qg-hint">
        Inspector: "{want === -1 ? "Left!" : want === 1 ? "Right!" : "Seedha!"}" · {s.course.hint}
      </p>
      <div class="qg-row">
        <button type="button" class="qg-btn" onClick={() => go(-1)} disabled={done}>
          ⬅️ Left <kbd>←</kbd>
        </button>
        <button type="button" class="qg-btn" onClick={() => go(1)} disabled={done}>
          Right ➡️ <kbd>→</kbd>
        </button>
      </div>
      {done && (
        <Result
          score={trackScore(s)}
          pass={pass}
          note={s.faults === 0 ? "Inspector ne sar hilaya. Ekdum saaf." : `${s.faults} galti. ${s.course.fault}`}
          onDone={() => finish(trackScore(s))}
        />
      )}
    </div>
  );
}
