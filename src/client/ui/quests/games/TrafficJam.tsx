import { useEffect, useMemo, useState } from "preact/hooks";
import { canExit, JAM_SECONDS, JAM_SIZE, jamScore, makeJam, type Vehicle } from "../../../../shared/quests/games";
import { Result } from "./Result";
import type { GameProps } from "./types";

const ICON = { bike: "🏍️", auto: "🛺", car: "🚗" } as const;
const ARROW = { up: "⬆", down: "⬇", left: "⬅", right: "➡" } as const;
const CELL = 100 / JAM_SIZE;

/**
 * The evening jam at the chauraha: every vehicle faces the way it wants to leave. Tap one to drive it
 * off the grid, but only if nothing is in its way, or it honks. Clear them in the right order.
 */
export function TrafficJam({ seed, finish, pass }: GameProps & { pass: number }) {
  const start = useMemo(() => makeJam(seed), [seed]);
  const [vehicles, setVehicles] = useState<Vehicle[]>(start);
  const [honk, setHonk] = useState<{ id: number; n: number } | null>(null);
  const [blockedTaps, setBlockedTaps] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(JAM_SECONDS);
  const over = vehicles.length === 0 || secondsLeft <= 0;

  useEffect(() => {
    if (over) return;
    // Real elapsed time, not timer ticks: late intervals must not stretch the clock.
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      setSecondsLeft((s) => Math.max(0, s - dt));
    }, 250);
    return () => clearInterval(id);
  }, [over]);

  function tap(v: Vehicle) {
    if (over) return;
    if (canExit(vehicles, v.id)) {
      setVehicles((vs) => vs.filter((x) => x.id !== v.id));
      return;
    }
    setBlockedTaps((n) => n + 1);
    setHonk({ id: v.id, n: blockedTaps });
  }

  const cleared = start.length - vehicles.length;
  const score = jamScore({ total: start.length, cleared, blockedTaps, secondsLeft });
  return (
    <div class="qg qg-jam">
      <div class="qg-bar">
        <span>⏱ {Math.ceil(secondsLeft)}s</span>
        <span>
          Nikle {cleared}/{start.length}
        </span>
        <span>📢 {blockedTaps}</span>
      </div>
      <div class="qg-jam-grid">
        {vehicles.map((v) => (
          <button
            type="button"
            key={v.id}
            class={`qg-veh qg-veh-${v.kind} qg-len-${v.len} qg-dir-${v.dir}${honk?.id === v.id ? ` qg-honk-${honk.n % 2}` : ""}`}
            style={{
              left: `${v.c * CELL}%`,
              top: `${v.r * CELL}%`,
              width: `${(v.dir === "left" || v.dir === "right" ? v.len : 1) * CELL}%`,
              height: `${(v.dir === "up" || v.dir === "down" ? v.len : 1) * CELL}%`,
            }}
            aria-label={`${v.kind} ${v.dir}`}
            onClick={() => tap(v)}
          >
            <span>{ICON[v.kind]}</span>
            <i>{ARROW[v.dir]}</i>
          </button>
        ))}
      </div>
      <p class="qg-hint">{honk ? "Peeeep! Raasta band hai." : "Jiske aage raasta khaali ho, usse nikaalo."}</p>
      {over && (
        <Result
          score={score}
          pass={pass}
          note={vehicles.length === 0 ? "Chauraha khaali!" : "Time khatam, jam abhi bhi hai."}
          onDone={() => finish(score)}
        />
      )}
    </div>
  );
}
