import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { realToGame } from "../../../shared/clock";
import { APP_LOOKS, type AppLook, BATTERY, CARRIER, PHONE_APPS, type PhoneApp } from "./apps";
import "./Phone.css";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "09:41" on the World Clock. */
export function phoneTime(realMs: number): string {
  const t = realToGame(realMs);
  return `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}`;
}

/** "Wednesday, 24 Mar" on the World Clock. */
export function phoneDate(realMs: number): string {
  const t = realToGame(realMs);
  return `${WEEKDAYS[t.weekday]}, ${t.day} ${MONTHS[t.month - 1]}`;
}

function useNow(everyMs = 5_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

export function AppGlyph({ look, size = 30 }: { look: AppLook; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={look.path} />
    </svg>
  );
}

function StatusBar({ now }: { now: number }) {
  return (
    <div class="phone-status">
      <span class="phone-status-time">{phoneTime(now)}</span>
      <span class="phone-notch" aria-hidden="true" />
      <span class="phone-status-right">
        <span class="phone-signal" title="One bar. Always one bar.">
          <i class="on" />
          <i />
          <i />
          <i />
        </span>
        <span class="phone-carrier">{CARRIER}</span>
        <span class="phone-battery" title={`${BATTERY}%. It has been ${BATTERY}% since 2019.`}>
          <span class="phone-battery-fill" style={{ width: `${BATTERY}%` }} />
        </span>
        <span class="phone-battery-text">{BATTERY}%</span>
      </span>
    </div>
  );
}

function HomeScreen(props: {
  now: number;
  badges: Partial<Record<PhoneApp, number>>;
  onOpen: (app: PhoneApp) => void;
}) {
  return (
    <div class="phone-home">
      <div class="phone-widget">
        <div class="phone-widget-time">{phoneTime(props.now)}</div>
        <div class="phone-widget-date">{phoneDate(props.now)}</div>
        <div class="phone-widget-aqi">AQI 412 · Severe · "Fresh air" (sarcastic)</div>
      </div>
      <div class="phone-grid">
        {PHONE_APPS.filter((id) => !DOCK.includes(id)).map((id, i) => (
          <AppButton key={id} id={id} order={i} badge={props.badges[id] ?? 0} onOpen={props.onOpen} />
        ))}
      </div>
      <div class="phone-dock">
        {DOCK.map((id, i) => (
          <AppButton key={id} id={id} order={8 + i} badge={props.badges[id] ?? 0} onOpen={props.onOpen} />
        ))}
      </div>
    </div>
  );
}

/** The four apps on the dock at the bottom of the home screen. */
const DOCK: readonly PhoneApp[] = ["whatsupp", "maaps", "zwiggy", "ubar"];

function AppButton(props: { id: PhoneApp; order: number; badge: number; onOpen: (app: PhoneApp) => void }) {
  const look = APP_LOOKS[props.id];
  return (
    <button
      type="button"
      class="phone-app"
      aria-label={props.badge > 0 ? `${look.label}, ${props.badge} new` : look.label}
      style={{ animationDelay: `${60 + props.order * 45}ms` }}
      onClick={() => props.onOpen(props.id)}
    >
      <span
        class="phone-app-icon"
        style={{ background: `linear-gradient(160deg, ${look.colours[0]}, ${look.colours[1]})` }}
      >
        <AppGlyph look={look} />
        {props.badge > 0 && <span class="phone-badge">{props.badge > 9 ? "9+" : props.badge}</span>}
      </span>
      <span class="phone-app-label">{look.label}</span>
    </button>
  );
}

/**
 * The Player's mobile phone: slides up over the game with a notch, a status bar (World Clock
 * time, one bar of signal, battery forever at 14%), a home screen of parody apps and a home bar.
 * `children` is the open app's screen.
 */
export function Phone(props: {
  app: PhoneApp | "home";
  badges: Partial<Record<PhoneApp, number>>;
  onOpen: (app: PhoneApp | "home") => void;
  onClose: () => void;
  children?: ComponentChildren;
}) {
  const now = useNow();
  const { app, onOpen, onClose } = props;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (app === "home") onClose();
      else onOpen("home");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [app, onOpen, onClose]);

  const look = app === "home" ? null : APP_LOOKS[app];
  return (
    <div class="phone" role="dialog" aria-label={look ? `Phone: ${look.label}` : "Phone"}>
      <div class="phone-screen">
        <StatusBar now={now} />
        {look ? (
          <div class="phone-appview" key={app}>
            <header class="phone-appbar" style={{ background: look.header }}>
              <button type="button" class="phone-back" aria-label="Back to home screen" onClick={() => onOpen("home")}>
                ‹
              </button>
              <AppGlyph look={look} size={20} />
              <h2>{look.label}</h2>
            </header>
            <div class="phone-appbody">{props.children}</div>
          </div>
        ) : (
          <HomeScreen now={now} badges={props.badges} onOpen={onOpen} />
        )}
        <button
          type="button"
          class="phone-homebar"
          aria-label={app === "home" ? "Put the phone away" : "Home screen"}
          onClick={() => (app === "home" ? onClose() : onOpen("home"))}
        />
      </div>
    </div>
  );
}
