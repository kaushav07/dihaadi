import { useEffect, useRef, useState } from "preact/hooks";
import { realToGame } from "../../shared/clock";
import { countUp, floatText, flyCoins, formatRupees, shake } from "../juice";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "14 Mar 2027 · 09:40", the World Clock now. */
export function gameClockLabel(realMs: number): string {
  const t = realToGame(realMs);
  const hh = String(t.hour).padStart(2, "0");
  const mm = String(t.minute).padStart(2, "0");
  return `${t.day} ${MONTHS[t.month - 1]} ${t.year} · ${hh}:${mm}`;
}

/**
 * The top bar: who you are (tap for your Profile), your bank balance and the World Clock.
 * When the balance goes up, coins fly into the wallet and it counts up; when it goes down,
 * the loss floats off and the wallet shakes.
 */
export function Hud({ name, balance, onProfile }: { name: string; balance: number | null; onProfile: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const shown = useRef<number | null>(null);
  const amount = useRef<HTMLSpanElement>(null);
  const icon = useRef<HTMLSpanElement>(null);
  const wallet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const el = amount.current;
    if (!el || balance === null) return;
    const before = shown.current;
    shown.current = balance;
    if (before === null || before === balance) {
      el.textContent = formatRupees(balance);
      return;
    }
    const delta = balance - before;
    if (delta > 0 && icon.current) {
      void flyCoins(
        { x: innerWidth / 2, y: innerHeight / 2 },
        icon.current,
        Math.min(14, 6 + Math.round(delta / 10_000)),
      );
      countUp(el, before, balance, 1200);
    } else {
      if (wallet.current) {
        floatText(wallet.current, formatRupees(delta), "#ff8a8a");
        shake(wallet.current, 5);
      }
      countUp(el, before, balance, 500);
    }
  }, [balance]);

  return (
    <div class="hud">
      <button type="button" class="pill" onClick={onProfile} aria-label="Your Profile">
        <span class="pill-icon pill-icon-me" aria-hidden="true">
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span class="pill-text">{name}</span>
      </button>
      {balance !== null && (
        <div class={balance < 0 ? "pill pill-negative" : "pill"} ref={wallet} title="Bank balance">
          <span class="pill-icon pill-icon-cash" ref={icon} aria-hidden="true">
            ₹
          </span>
          {/* Filled in by the effect above, so count-ups own the text. */}
          <span ref={amount} />
        </div>
      )}
      <div class="pill hud-clock" title="World Clock">
        <span class="pill-icon pill-icon-date" aria-hidden="true">
          ☕
        </span>
        <span class="pill-text">{gameClockLabel(now)}</span>
      </div>
    </div>
  );
}
