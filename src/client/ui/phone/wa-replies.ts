import type { ChatMessage } from "../../../shared/schema/phone";

/** What the Player typed in a WhatsUpp chat, and the reply it got; kept on this device only. */
export type TypedMessages = Record<string, ChatMessage[]>;

const KEY = "dihaadi:whatsupp-typed";
/** Each chat keeps only the latest typed messages. */
export const KEEP_PER_CHAT = 40;
export const MAX_TYPED = 300;

/** A reply to a word the Player used, for any chat. */
const KEYWORDS: readonly { words: readonly string[]; reply: Record<string, string> & { any: string } }[] = [
  {
    words: ["khana", "khaana", "khaya", "food", "dinner", "lunch"],
    reply: {
      mummy: "Achha beta! Kya khaya? Sabzi bhi khana, sirf momos nahi 😄",
      "engineers-2019": "Party kab de raha hai? 🍕",
      any: "Bon appétit 😄",
    },
  },
  {
    words: ["rent", "kiraya", "paisa", "paise", "money"],
    reply: {
      "sharma-ji": "Beta, 5 tareekh tak de dena. Baaki sab theek?",
      mummy: "Paise ki tension mat lena. Chahiye toh bata dena, Papa bhej denge.",
      any: "Haan, dekh lete hain 👍",
    },
  },
  {
    words: ["salary", "appraisal", "hike", "leave", "chhutti"],
    reply: {
      hr: "Thanks for reaching out! Please raise it on the HR portal, we'll get back in 3-5 working days 🙏",
      "engineers-2019": "Hike? Bhai tu toh ameer ho gaya 😂",
      any: "Achha, dekhte hain.",
    },
  },
  {
    words: ["miss", "love", "ghar", "aaunga"],
    reply: {
      mummy: "Hum bhi miss karte hain beta ❤️ Jaldi aana.",
      "engineers-2019": "Aww 🥹 reunion plan karte hain!",
      any: "❤️",
    },
  },
];

/** The usual replies, per chat, when no keyword matches. */
const USUAL: Record<string, readonly string[]> = {
  mummy: [
    "Achha beta 😊",
    "Theek hai, dhyaan rakhna!",
    "Papa bhi pooch rahe the tumhare baare mein.",
    "Video call karna raat ko.",
  ],
  "sharma-ji": ["Haan beta.", "Theek hai. Paani ki tanki band mat karna bas.", "Achha achha 👍"],
  hr: ["Noted, thank you!", "Thanks! We'll get back to you.", "Please check the policy document shared earlier 🙏"],
  recruiter: [
    "Great! Can you share your updated CV?",
    "What's your current CTC and notice period?",
    "Will connect you with the client shortly.",
  ],
  "engineers-2019": ["😂😂", "Bhai sahi hai", "Kal Hauz Khas chalein?", "Seen by 14"],
};
const ANY = ["👍", "Achha!", "Haha 😄", "Theek hai"];

/** The reply a chat sends to the Player's message: a keyword answer first, otherwise a usual line. */
export function replyFor(chatId: string, text: string, n: number): string {
  const lower = text.toLowerCase();
  for (const k of KEYWORDS) {
    if (k.words.some((w) => lower.includes(w))) return k.reply[chatId] ?? k.reply.any;
  }
  const pool = USUAL[chatId] ?? ANY;
  return pool[n % pool.length] as string;
}

/** Adds a typed message and its reply to a chat, keeping only the latest ones. */
export function addTyped(all: TypedMessages, chatId: string, text: string): TypedMessages {
  const clean = text.trim().slice(0, MAX_TYPED);
  if (!clean) return all;
  const had = all[chatId] ?? [];
  const next: ChatMessage[] = [
    ...had,
    { from: "me", text: clean },
    { from: "them", text: replyFor(chatId, clean, had.length / 2) },
  ];
  return { ...all, [chatId]: next.slice(-KEEP_PER_CHAT) };
}

export function loadTyped(): TypedMessages {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as TypedMessages) : {};
  } catch {
    return {};
  }
}

export function saveTyped(all: TypedMessages): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the chat still works for this session.
  }
}
