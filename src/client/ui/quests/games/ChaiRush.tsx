import { useEffect, useRef, useState } from "preact/hooks";
import {
  CHAI_SECONDS,
  type ChaiState,
  chaiScore,
  type Ingredient,
  serveChai,
  startChai,
  tickChai,
} from "../../../../shared/quests/games";
import { Result } from "./Result";
import type { GameProps } from "./types";

const TOPPINGS: { id: Ingredient; label: string; key: string }[] = [
  { id: "cutting", label: "Cutting", key: "1" },
  { id: "adrak", label: "Adrak", key: "2" },
  { id: "elaichi", label: "Elaichi", key: "3" },
];
const LABEL: Record<Ingredient, string> = { cutting: "Cutting", adrak: "Adrak", elaichi: "Elaichi" };

/** The chaiwala's rush: build the cup each customer asks for and serve it before they walk off. */
export function ChaiRush({ seed, finish, pass }: GameProps & { pass: number }) {
  const game = useRef<ChaiState>(startChai(seed));
  const [, render] = useState(0);
  const [cup, setCup] = useState<Ingredient[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(CHAI_SECONDS);
  const [flash, setFlash] = useState("");
  const over = secondsLeft <= 0;

  useEffect(() => {
    if (over) return;
    // Count real elapsed time, not timer ticks: a busy main thread fires intervals late, and the
    // 40-second rush must still last 40 seconds.
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.5, (now - last) / 1000);
      last = now;
      game.current = tickChai(game.current, dt);
      setSecondsLeft((s) => Math.max(0, s - dt));
      render((n) => n + 1);
    }, 100);
    return () => clearInterval(id);
  }, [over]);

  const toggle = (i: Ingredient) => setCup((c) => (c.includes(i) ? c.filter((x) => x !== i) : [...c, i]));

  function serve() {
    if (over || cup.length === 0) return;
    const before = game.current.served;
    game.current = serveChai(game.current, cup);
    setFlash(game.current.served > before ? "Garam chai, serve ho gayi!" : "Ye toh kisi ne maangi hi nahi!");
    setCup([]);
    render((n) => n + 1);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = TOPPINGS.find((x) => x.key === e.key);
      if (t) toggle(t.id);
      else if (e.key === "Enter") {
        e.preventDefault();
        serve();
      } else return;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const s = game.current;
  const score = chaiScore(s);
  return (
    <div class="qg qg-chai">
      <div class="qg-bar">
        <span>⏱ {Math.ceil(secondsLeft)}s</span>
        <span>☕ {s.served}</span>
        <span>🏃 {s.walkedOff}</span>
      </div>
      <div class="qg-customers">
        {s.queue.map((c) => (
          <div key={c.id} class="qg-customer">
            <span aria-hidden="true">🧑</span>
            <strong>{c.order.map((o) => LABEL[o]).join(" + ")}</strong>
            <span class="qg-patience">
              <i
                class={c.left / c.patience < 0.35 ? "qg-patience-low" : ""}
                style={{ width: `${(100 * c.left) / c.patience}%` }}
              />
            </span>
          </div>
        ))}
        {s.queue.length === 0 && <p class="qg-hint">Koi nahi aaya… abhi.</p>}
      </div>
      <div class="qg-cup" aria-live="polite">
        🥛 {cup.length ? cup.map((o) => LABEL[o]).join(" + ") : "khaali glass"}
      </div>
      <div class="qg-row">
        {TOPPINGS.map((t) => (
          <button
            type="button"
            key={t.id}
            class={cup.includes(t.id) ? "qg-btn qg-btn-on" : "qg-btn"}
            aria-pressed={cup.includes(t.id)}
            onClick={() => toggle(t.id)}
          >
            {t.label} <kbd>{t.key}</kbd>
          </button>
        ))}
        <button type="button" class="qg-btn qg-btn-go" onClick={serve}>
          Serve <kbd>↵</kbd>
        </button>
      </div>
      <p class="qg-hint">{flash || "Jo customer maange, wahi sab daalo. Na kam, na zyada."}</p>
      {over && (
        <Result
          score={score}
          pass={pass}
          note={`${s.served} chai di, ${s.walkedOff} chale gaye.`}
          onDone={() => finish(score)}
        />
      )}
    </div>
  );
}
