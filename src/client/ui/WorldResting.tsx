import { useEffect, useState } from "preact/hooks";
import { formatIst } from "../../shared/free-tier";
import { getResting, onResting } from "../api";

function countdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

/** Full-screen notice shown while a Cloudflare free daily limit is used up. */
export function WorldResting() {
  const [resting, setResting] = useState(getResting());
  const [now, setNow] = useState(Date.now());

  useEffect(() => onResting(setResting), []);
  useEffect(() => {
    if (!resting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [resting]);

  if (!resting) return null;
  const remaining = new Date(resting.resetsAt).getTime() - now;

  return (
    <div class="world-resting" role="alert">
      <h1>The world is resting</h1>
      <p>Back at {formatIst(resting.resetsAt)} IST</p>
      <p class="world-resting-countdown">{countdown(remaining)}</p>
      <button type="button" onClick={() => location.reload()}>
        Try again
      </button>
    </div>
  );
}
