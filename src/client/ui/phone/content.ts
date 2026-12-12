import instaglamData from "../../../../data/phone/instaglam.json";
import whatsuppData from "../../../../data/phone/whatsupp.json";
import {
  type Chat,
  type ChatCondition,
  type ChatMessage,
  type InstaPost,
  instaglamSchema,
  whatsuppSchema,
} from "../../../shared/schema/phone";
import { scriptedCharacter } from "../../../shared/scripted-characters";
import { type StoryHome, tellLine } from "../../../shared/social/story";

/** The phone's scripted content, validated. Throws at load if the data is invalid. */
export const whatsupp = whatsuppSchema.parse(whatsuppData);
export const instaglam = instaglamSchema.parse(instaglamData);

/** What the chats react to: the Life right now. */
export type ChatContext = {
  name: string;
  company: string | null;
  /** Where the Player is, as a name. */
  place: string;
  atHome: boolean;
  balance: number;
  rent: number;
  /** The Player's home, so the chats name the real Area and home kind ({area}, {home}, {landlord}). */
  home: StoryHome;
  /** In-hand on the latest payslip, or null before the first one with money in it. */
  inHand: number | null;
  /** World Clock hour (0-24, fractions allowed), day of the month and days in it. */
  hour: number;
  day: number;
  daysInMonth: number;
};

/** Below this the chats call the Player broke. */
export const BROKE_UNDER = 2_000;

export function conditionsNow(ctx: ChatContext): Set<ChatCondition> {
  const on = new Set<ChatCondition>();
  if (ctx.balance < BROKE_UNDER) on.add("broke");
  on.add(ctx.company ? "employed" : "jobless");
  if (ctx.inHand !== null) on.add("paid");
  on.add(ctx.atHome ? "atHome" : "away");
  on.add(ctx.hour >= 22 || ctx.hour < 6 ? "night" : "day");
  if (ctx.day > ctx.daysInMonth - 7) on.add("payWeek");
  if (ctx.day <= 3) on.add("monthStart");
  return on;
}

// One formatter, not one per call: `toLocaleString` builds a new one each time, and every chat
// message is filled on each render of the phone.
const INR = new Intl.NumberFormat("en-IN");
const rupees = (n: number) => INR.format(n);

/** Fills {name}, {company}, {place}, {rent}, {inhand}, {balance}, then the home's {area}, {home}, {landlord}, {aunty}. */
export function fillChatText(text: string, ctx: ChatContext): string {
  if (!text.includes("{")) return text;
  const filled = text
    .replaceAll("{name}", ctx.name)
    .replaceAll("{company}", ctx.company ?? "office")
    .replaceAll("{place}", ctx.place)
    .replaceAll("{rent}", rupees(ctx.rent))
    .replaceAll("{inhand}", rupees(ctx.inHand ?? 0))
    .replaceAll("{balance}", rupees(ctx.balance));
  return tellLine(filled, ctx.home);
}

const holds = (when: ChatCondition[] | undefined, on: Set<ChatCondition>) => (when ?? []).every((c) => on.has(c));

export type VisibleChat = Omit<Chat, "messages" | "when"> & { messages: ChatMessage[] };

/** The chats that show now, each with only the messages that hold, filled in. */
export function visibleChats(chats: Chat[], ctx: ChatContext): VisibleChat[] {
  const on = conditionsNow(ctx);
  return chats
    .filter((chat) => holds(chat.when, on))
    .map(({ when: _, ...chat }) => ({
      ...chat,
      name: fillChatText(chat.name, ctx),
      messages: chat.messages
        .filter((m) => holds(m.when, on))
        .map((m) => ({ from: m.from, text: fillChatText(m.text, ctx) })),
    }));
}

/** A short key for a chat's latest message, so the phone can tell when something new arrived. */
export function lastMessageKey(chat: VisibleChat): string {
  const last = chat.messages[chat.messages.length - 1];
  return `${chat.id}:${chat.messages.length}:${last?.text.length ?? 0}`;
}

/** Who posted: a Scripted Character's name and Company, or the street character's name. */
export function postAuthor(post: InstaPost): { name: string; handle: string } {
  const character = post.characterId ? scriptedCharacter(post.characterId) : undefined;
  const name = character?.name ?? post.npc ?? "Someone";
  return {
    name,
    handle: `@${name
      .toLowerCase()
      .replace(/[^a-z]+/g, "_")
      .replace(/^_|_$/g, "")}`,
  };
}

/** "18.4k", "4.1M": likes the way the app shows them. */
export function formatLikes(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return n.toLocaleString("en-IN");
}
