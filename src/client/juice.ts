/**
 * Game-feel motion for the DOM UI: press squash, confetti bursts, coins flying to the wallet,
 * count-ups, shakes and the scene wipe. Built on the Web Animations API, so no library is needed.
 * Every effect becomes instant (or is skipped) when the Player asks for reduced motion.
 */

/** Easing with a small overshoot, for things that pop in. */
export const EASE_BACK = "cubic-bezier(0.34, 1.56, 0.64, 1)";
export const EASE_IN = "cubic-bezier(0.55, 0, 1, 0.45)";

export const PALETTE = ["#ffb703", "#ff3d81", "#22b45a", "#2f8cff", "#fff6e0"];

export function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** ₹ with Indian digit grouping; negative amounts keep the minus in front of the sign. */
export function formatRupees(n: number): string {
  const r = Math.round(n);
  return `${r < 0 ? "-" : ""}₹${Math.abs(r).toLocaleString("en-IN")}`;
}

/** A point on a quadratic Bézier curve, for coins arcing towards the wallet. */
export function quadPoint(
  t: number,
  p0: { x: number; y: number },
  c: { x: number; y: number },
  p1: { x: number; y: number },
): { x: number; y: number } {
  const u = 1 - t;
  return { x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x, y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y };
}

/** Ease-out cubic, used by count-ups so numbers settle rather than stop dead. */
export function easeOutCubic(t: number): number {
  return 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
}

/** The full-screen layer that holds particles and the wipe; created on first use. */
function fxLayer(): HTMLElement {
  let el = document.getElementById("fx");
  if (!el) {
    el = document.createElement("div");
    el.id = "fx";
    document.body.appendChild(el);
  }
  return el;
}

function centre(el: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Squash on press, then spring back: the chunky-button feel. */
export function press(el: HTMLElement): void {
  if (reducedMotion()) return;
  el.animate(
    [
      { transform: "scale(1)" },
      { transform: "scale(1.05, 0.9)", offset: 0.15 },
      { transform: "scale(0.97, 1.03)", offset: 0.45 },
      { transform: "scale(1.01, 0.99)", offset: 0.7 },
      { transform: "scale(1)" },
    ],
    { duration: 420, easing: "ease-out" },
  );
}

/** A scale bump, for counters that just changed. */
export function bump(el: Element, scale = 1.2): void {
  if (reducedMotion()) return;
  el.animate([{ transform: `scale(${scale})` }, { transform: "scale(1)" }], { duration: 320, easing: EASE_BACK });
}

export function shake(el: Element, amount = 8): void {
  if (reducedMotion()) return;
  const a = amount;
  el.animate(
    [0, -a, a, -a * 0.6, a * 0.6, -a * 0.3, 0].map((x) => ({ transform: `translateX(${x}px)` })),
    { duration: 400 },
  );
}

/** Confetti bits flying out from a point on screen (or from an element's centre). */
export function burst(from: Element | { x: number; y: number }, count = 14, colours = PALETTE): void {
  if (reducedMotion()) return;
  const at = from instanceof Element ? centre(from) : from;
  const layer = fxLayer();
  for (let i = 0; i < count; i++) {
    const bit = document.createElement("i");
    bit.className = "fx-bit";
    const size = 6 + Math.random() * 6;
    bit.style.left = `${at.x}px`;
    bit.style.top = `${at.y}px`;
    bit.style.width = `${size}px`;
    bit.style.height = `${Math.random() < 0.5 ? size : size / 2}px`;
    bit.style.background = colours[i % colours.length] ?? "#fff";
    bit.style.borderRadius = Math.random() < 0.5 ? "50%" : "2px";
    layer.appendChild(bit);
    const angle = Math.random() * Math.PI * 2;
    const dist = 40 + Math.random() * 80;
    const spin = Math.random() * 720 - 360;
    bit
      .animate(
        [
          { transform: "translate(-50%, -50%) rotate(0deg)", opacity: 1 },
          {
            transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist + 40}px)) rotate(${spin}deg)`,
            opacity: 0,
          },
        ],
        { duration: 600 + Math.random() * 400, easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" },
      )
      .finished.finally(() => bit.remove());
  }
}

/**
 * Rupee coins arc from one element to another, one after another; the target bumps as each
 * lands. Resolves when the last coin arrives.
 */
export function flyCoins(from: Element | { x: number; y: number }, to: Element, count = 10): Promise<void> {
  if (reducedMotion()) return Promise.resolve();
  const start = from instanceof Element ? centre(from) : from;
  const end = centre(to);
  const layer = fxLayer();
  const flights: Promise<void>[] = [];
  for (let i = 0; i < count; i++) {
    const coin = document.createElement("i");
    coin.className = "fx-coin";
    coin.textContent = "₹";
    layer.appendChild(coin);
    const ctrl = {
      x: start.x + (end.x - start.x) * (0.2 + Math.random() * 0.4) + (Math.random() * 120 - 60),
      y: Math.min(start.y, end.y) - (40 + Math.random() * 90),
    };
    const frames: Keyframe[] = [];
    for (let s = 0; s <= 10; s++) {
      const p = quadPoint(s / 10, start, ctrl, end);
      frames.push({ transform: `translate(${p.x - 12}px, ${p.y - 12}px) scale(${s === 0 ? 0 : 1})` });
    }
    flights.push(
      coin
        .animate(frames, { duration: 650, delay: i * 60, easing: "ease-in", fill: "backwards" })
        .finished.then(() => {
          coin.remove();
          bump(to, 1.25);
        }),
    );
  }
  return Promise.all(flights).then(() => undefined);
}

/** Counts an element's text from one rupee amount to another. */
export function countUp(el: HTMLElement, from: number, to: number, ms = 900, format = formatRupees): void {
  if (reducedMotion() || from === to) {
    el.textContent = format(to);
    return;
  }
  const t0 = performance.now();
  const step = (now: number) => {
    const t = (now - t0) / ms;
    el.textContent = format(from + (to - from) * easeOutCubic(t));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** A number that floats up and fades, like "-₹43" over the wallet. */
export function floatText(from: Element, text: string, colour: string): void {
  if (reducedMotion()) return;
  const at = centre(from);
  const el = document.createElement("i");
  el.className = "fx-float";
  el.textContent = text;
  el.style.left = `${at.x}px`;
  el.style.top = `${at.y + 18}px`;
  el.style.color = colour;
  fxLayer().appendChild(el);
  el.animate(
    [
      { transform: "translate(-50%, 0) scale(0.6)", opacity: 0 },
      { transform: "translate(-50%, -10px) scale(1.1)", opacity: 1, offset: 0.2 },
      { transform: "translate(-50%, -40px) scale(1)", opacity: 0 },
    ],
    { duration: 1100, easing: "ease-out" },
  ).finished.finally(() => el.remove());
}

/**
 * The auto-rickshaw wipe: green-and-yellow stripes close in as a circle, `swap` runs while the
 * screen is covered, then the circle opens again.
 */
export async function wipe(swap: () => void): Promise<void> {
  if (reducedMotion()) {
    swap();
    return;
  }
  const el = document.createElement("div");
  el.className = "fx-wipe";
  fxLayer().appendChild(el);
  await el.animate([{ clipPath: "circle(0% at 50% 50%)" }, { clipPath: "circle(75% at 50% 50%)" }], {
    duration: 320,
    easing: EASE_IN,
    fill: "forwards",
  }).finished;
  swap();
  await el.animate([{ clipPath: "circle(75% at 50% 50%)" }, { clipPath: "circle(0% at 50% 50%)" }], {
    duration: 360,
    delay: 80,
    easing: "ease-out",
    fill: "forwards",
  }).finished;
  el.remove();
}

/** Every button in the UI squashes on finger-down, not on release. Call once at startup. */
export function installPressFeedback(root: HTMLElement): void {
  root.addEventListener("pointerdown", (e) => {
    const target = (e.target as Element | null)?.closest<HTMLElement>("button, .auth-button, .tab");
    if (target && !(target as HTMLButtonElement).disabled) press(target);
  });
}
