import { realToGame } from "../clock";
import { gameMinutesBetween } from "../needs";
import type { DatingStatus } from "../social/dating";
import { seededRng } from "../world/random";

/**
 * Family calls and mood. Mummy or Papa call some evenings; picking up lifts the mood a little,
 * missing several in a row dips it gently, and they never guilt-trip. Mood (0-100) drifts back
 * to its resting level with the World Clock, worked out on read (ADR 0005).
 */

export const MOOD_REST = 60;
/** Points a game day that mood moves back towards rest. */
export const MOOD_DRIFT_PER_DAY = 3;

export type MoodRecord = { value: number; at: number };

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export function moodAt(record: MoodRecord | null, now: number): number {
  if (!record) return MOOD_REST;
  const days = gameMinutesBetween(record.at, now) / 1440;
  const gap = record.value - MOOD_REST;
  const step = Math.min(Math.abs(gap), MOOD_DRIFT_PER_DAY * days);
  return clamp(record.value - Math.sign(gap) * step);
}

export function addMood(record: MoodRecord | null, delta: number, now: number): MoodRecord {
  return { value: clamp(moodAt(record, now) + delta), at: now };
}

export function moodLabel(mood: number): string {
  if (mood >= 80) return "Khush (on top of the world)";
  if (mood >= 60) return "Theek-thaak";
  if (mood >= 40) return "Thoda low";
  return "Udaas (needs chai and a call home)";
}

export type Caller = "Mummy" | "Papa";

export type FamilyCall = {
  /** The game date, "YYYY-MM-DD": one call a day at most. */
  id: string;
  caller: Caller;
  line: string;
  /** Game hours the phone rings, [start, end). */
  from: number;
  to: number;
};

const LINES: Readonly<Record<Caller, readonly string[]>> = {
  Mummy: [
    "Beta, khaana khaya?",
    "Ghar kab aa rahe ho? Tumhare liye laddoo bana ke rakhe hain.",
    "Sharma aunty ki beti ki shaadi hai… tumhari kab? Achha achha, koi jaldi nahi.",
    "Thand hai wahan? Sweater pehenna, haan!",
    "Doodh peete raho, kamzor lag rahe the video call pe.",
    "Paise ki tension mat lena, bas apna dhyaan rakhna.",
  ],
  Papa: [
    "Office theek chal raha hai? Boss ko jawab mat dena… zyada.",
    "Scooter ki service karwa li. Tum metro se jaate ho na? Achha hai.",
    "FD karwa lena kuch, SIP bhi. Main bhi seekh raha hoon YouTube se.",
    "Ghar kab aa rahe ho? Tumhari mummy roz poochti hai. Main bhi.",
    "Khaana time pe khaya karo. Bahar ka kam.",
  ],
};

export const REPLIES: readonly { id: string; text: string; mood: number }[] = [
  { id: "ate", text: "Haan, kha liya! Aap batao?", mood: 6 },
  { id: "soon", text: "Jaldi aaunga, pakka. Diwali pe.", mood: 6 },
  { id: "busy", text: "Thoda busy hoon, raat ko baat karte hain?", mood: 3 },
];

/** Chance of a call on a given game evening. */
export const CALL_CHANCE = 0.4;

/** Today's call, if Mummy or Papa ring this game day (evenings, 19:00-23:00). */
export function callOn(playerId: string, date: { year: number; month: number; day: number }): FamilyCall | null {
  const id = `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
  const rng = seededRng(`family:${playerId}:${id}`);
  if (!rng.chance(CALL_CHANCE)) return null;
  const caller: Caller = rng.chance(0.6) ? "Mummy" : "Papa";
  const from = rng.int(19, 21);
  return { id, caller, line: rng.pick(LINES[caller]), from, to: from + 2 };
}

/**
 * What Mummy-Papa have heard: whether the Player is seeing someone, and a visit they are planning
 * (the line that announces it, while it is still ahead).
 */
export type FamilyNews = { dating: DatingStatus; visitLine: string | null };

/**
 * The call's line with the family's news: a planned visit is always the news; otherwise, about
 * half the calls while the Player is seeing someone, they ask. Gently.
 */
export function familyCallLine(call: FamilyCall, news: FamilyNews | null): string {
  if (!news) return call.line;
  if (news.visitLine) return news.visitLine;
  if (news.dating === "single" || !seededRng(`news:${call.id}`).chance(0.5)) return call.line;
  if (news.dating === "official")
    return call.caller === "Mummy"
      ? "Beta, kab milwaoge? Bas ek video call. Papa ne naya kurta bhi le liya hai iske liye."
      : "Tumhari Mummy ne sabko bata diya hai. Main toh bas itna poochunga: khaana saath khaate ho?";
  return call.caller === "Mummy"
    ? "Beta, koi hai kya? Aajkal awaaz mein alag si khushi hai."
    : "Tumhari Mummy pooch rahi hai 'koi hai kya'. Main nahi pooch raha. Waise... hai kya?";
}

/** The call ringing right now, if any. */
export function ringingAt(playerId: string, now: number): FamilyCall | null {
  const t = realToGame(now);
  const call = callOn(playerId, t);
  return call && t.hour >= call.from && t.hour < call.to ? call : null;
}

export type FamilyState = {
  /** Calls missed in a row (reset by picking up or calling back). */
  missedStreak: number;
  /** Last call answered or missed, by id, so it counts once. */
  lastCallId: string | null;
  /** Rupees sent home, all time. */
  sentHome: number;
  /** Whether Mummy-Papa's send-off money for the first PG has arrived. */
  sendOffSent: boolean;
};

export const FAMILY_START: FamilyState = { missedStreak: 0, lastCallId: null, sentHome: 0, sendOffSent: false };

/**
 * What the family sends once, on the first day in Delhi: enough for the cheapest PG's deposit and
 * first month (see moveInCost), so moving out of the starter room is a choice from day one.
 */
export const SEND_OFF = 15_000;
/** Missed calls in a row before mood dips, and by how much each time after. */
export const MISSED_BEFORE_DIP = 3;
export const MISSED_DIP = 2;

export function answerCall(
  state: FamilyState,
  callId: string,
  replyMood: number,
): { state: FamilyState; mood: number } {
  if (state.lastCallId === callId) return { state, mood: 0 };
  return { state: { ...state, missedStreak: 0, lastCallId: callId }, mood: replyMood };
}

/** Declining or letting it ring out: gentle, and only after a few in a row. */
export function missCall(state: FamilyState, callId: string): { state: FamilyState; mood: number } {
  if (state.lastCallId === callId) return { state, mood: 0 };
  const missedStreak = state.missedStreak + 1;
  return {
    state: { ...state, missedStreak, lastCallId: callId },
    mood: missedStreak >= MISSED_BEFORE_DIP ? -MISSED_DIP : 0,
  };
}

/** Calling back clears the streak and feels good. */
export function callBack(state: FamilyState): { state: FamilyState; mood: number } {
  return { state: { ...state, missedStreak: 0 }, mood: state.missedStreak > 0 ? 5 : 2 };
}

/** The warm text after missed calls. */
export function missedCallText(caller: Caller, streak: number): string {
  if (streak >= MISSED_BEFORE_DIP) return `${caller}: ${streak} missed calls. Sab theek? Jab free ho, call kar lena ❤️`;
  return `${caller}: Busy hoge. Koi baat nahi, khaana kha lena.`;
}

export const SEND_HOME_AMOUNTS = [1_000, 2_000, 5_000] as const;

/** Sending money home: optional, and they always say you shouldn't have. */
export function sendHomeMood(amount: number): number {
  return amount >= 5_000 ? 8 : amount >= 2_000 ? 6 : 4;
}
