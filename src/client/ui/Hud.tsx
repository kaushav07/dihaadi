import { useEffect, useRef, useState } from "preact/hooks";
import { realToGame } from "../../shared/clock";
import { LOW_NEED, type Needs } from "../../shared/needs";
import { SEASON_INFO } from "../../shared/seasons/season";
import type { WorldDay } from "../../shared/seasons/today";
import { WEATHER_INFO } from "../../shared/seasons/weather";
import { sfx } from "../audio";
import { dayHere } from "../game/world-day";
import { clockNow } from "../game/world-hour";
import { countUp, floatText, flyCoins, formatRupees, shake } from "../juice";
import { type Mood, moodNow, onMood } from "../mood";
import { refreshMood } from "../net/economy";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "14 Mar 2027 · 09:40", the World Clock now. */
export function gameClockLabel(realMs: number): string {
  const t = realToGame(realMs);
  const hh = String(t.hour).padStart(2, "0");
  const mm = String(t.minute).padStart(2, "0");
  return `${t.day} ${MONTHS[t.month - 1]} ${t.year} · ${hh}:${mm}`;
}

/** The season pill: the season, the weather and any festival, short for the bar and long for the tooltip. */
export function seasonLabel(day: Pick<WorldDay, "season" | "weather" | "festivals">, mood: Mood | null = null) {
  const season = SEASON_INFO[day.season];
  const weather = WEATHER_INFO[day.weather];
  const festival = day.festivals[0]?.festival;
  const iconList = [season.emoji, weather.emoji, festival?.emoji, mood?.emoji].filter((e): e is string => !!e);
  const icons = iconList.join("");
  const text = festival ? festival.name : season.name;
  const title = [
    `${season.name}: ${season.blurb}`,
    `Mausam: ${weather.name}`,
    ...day.festivals.map((f) => `${f.festival.emoji} ${f.festival.name}`),
    ...(mood ? [`Mood: ${mood.label} (${mood.value}/100, work ${mood.value >= 50 ? "+5%" : "−5%"})`] : []),
  ].join("\n");
  return { icons, iconList, text, title };
}

/**
 * The top bar: who you are (tap for your Profile), your bank balance and the World Clock.
 * When the balance goes up, coins fly into the wallet and it counts up; when it goes down,
 * the loss floats off and the wallet shakes.
 */
/** Bhookh and Energy as two small bars; a low one turns pink and pulses. Tap to open the bag. */
export function NeedsPill({ needs, onOpen }: { needs: Needs; onOpen?: () => void }) {
  const bar = (icon: string, label: string, value: number) => (
    <span class={value < LOW_NEED ? "needs-row needs-low" : "needs-row"} title={`${label}: ${value}/100`}>
      <span aria-hidden="true">{icon}</span>
      <span class="needs-bar" aria-hidden="true">
        <span class="needs-fill" style={{ width: `${value}%` }} />
      </span>
    </span>
  );
  return (
    <button
      type="button"
      class="pill needs-pill"
      onClick={onOpen}
      aria-label={`Bhookh ${needs.bhookh}, Energy ${needs.energy} (open Jhola)`}
    >
      {bar("🍛", "Bhookh", needs.bhookh)}
      {bar("⚡", "Energy", needs.energy)}
    </button>
  );
}

export function Hud({
  name,
  balance,
  onProfile,
  needs,
  onNeeds,
}: {
  name: string;
  balance: number | null;
  onProfile: () => void;
  needs?: Needs | null;
  onNeeds?: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const shown = useRef<number | null>(null);
  const amount = useRef<HTMLSpanElement>(null);
  const icon = useRef<HTMLSpanElement>(null);
  const wallet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // A game minute is two real seconds: a slower tick left the clock minutes behind the
    // cinema's and the stations' boards.
    const id = setInterval(() => setNow(Date.now()), 1_000);
    const off = onMood(() => setNow(Date.now()));
    return () => {
      clearInterval(id);
      off();
    };
  }, []);

  // The mood is the server's: look again when the Life changes (pay, moves, calls home).
  useEffect(() => {
    if (balance !== null) void refreshMood();
  }, [balance]);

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
    // Money in gets a rising "credited"; money out the UPI "ding".
    sfx(delta > 0 ? "credit" : "upi");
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
      <button type="button" class="pill hud-me" onClick={onProfile} aria-label="Your Profile">
        <span class="pill-icon pill-icon-me" aria-hidden="true">
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span class="pill-text">{name}</span>
      </button>
      {balance !== null && (
        <div
          class={balance < 0 ? "pill hud-wallet pill-negative" : "pill hud-wallet"}
          ref={wallet}
          title="Bank balance"
        >
          <span class="pill-icon pill-icon-cash" ref={icon} aria-hidden="true">
            ₹
          </span>
          {/* Filled in by the effect above, so count-ups own the text. */}
          <span ref={amount} />
        </div>
      )}
      {needs && <NeedsPill needs={needs} {...(onNeeds ? { onOpen: onNeeds } : {})} />}
      <SeasonPill now={now} />
      <div class="pill hud-clock" title="World Clock">
        <span class="pill-icon pill-icon-date" aria-hidden="true">
          ☕
        </span>
        <ClockText label={gameClockLabel(clockNow(now))} />
      </div>
    </div>
  );
}

/** "30 Apr 2025 · 12:10" in parts, so a phone can stack the time over the date. */
function ClockText({ label }: { label: string }) {
  const [date = "", time] = label.split(" · ");
  const year = date.slice(date.lastIndexOf(" "));
  return (
    <span class="pill-text">
      <span>
        {date.slice(0, -year.length)}
        <span class="hud-clock-year">{year}</span>
      </span>
      <span class="hud-clock-sep"> · </span>
      <span>{time}</span>
    </span>
  );
}

/** The season, the weather and today's festival, next to the clock. */
function SeasonPill({ now }: { now: number }) {
  const { iconList, text, title } = seasonLabel(dayHere(null, now), moodNow(now));
  return (
    <div class="pill hud-season" title={title} role="status" aria-label={title}>
      <span class="pill-icon hud-season-icons" aria-hidden="true">
        {iconList.map((icon, i) => (
          <span key={i}>{icon}</span>
        ))}
      </span>
      <span class="pill-text">{text}</span>
    </div>
  );
}
