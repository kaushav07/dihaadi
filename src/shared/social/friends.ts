import { ncrMap } from "../map";
import { NPC_SPRITES } from "../world/tiles";
import type { FriendId } from "./friend-ids";
import { onOutingHere } from "./plan-data";

/**
 * Friends: four recurring people with a Friendship level that rises as the Player meets them,
 * chats, has chai or a meal together, or helps out. Pure rules; the Worker keeps the points.
 */
export { FRIEND_IDS, type FriendId } from "./friend-ids";

/** What the Player can do with a friend once per game day each (help: once per game week). */
export const FRIEND_ACTIONS = ["chat", "chai", "eat", "help"] as const;
export type FriendAction = (typeof FRIEND_ACTIONS)[number];

/** Where and when: the place key the Player stands at (Home is `home`), their own Area, and the hour. */
export type MeetContext = { place: string; homeAreaId: string; hour: number; weekday: number };

export type Friend = {
  id: FriendId;
  name: string;
  /** "Flatmate", "Office buddy"... */
  role: string;
  avatar: string;
  colour: string;
  /** Index into the NPC sheets. */
  sprite: number;
  /** Where to find them, for the phone. */
  whereHint: string;
  hours: { from: number; to: number };
  /** Weekdays only (Mon to Fri), for the office buddy. */
  weekdaysOnly?: boolean;
  actions: readonly FriendAction[];
  /** What they say when you do each thing, by level band (0-1, 2-3, 4-5). */
  lines: Partial<Record<FriendAction, readonly [string, string, string]>>;
  /** What a meal or chai with them costs the Player, in rupees. */
  price: Partial<Record<FriendAction, number>>;
};

export const FRIENDS: readonly Friend[] = [
  {
    id: "bunty",
    name: "Bunty",
    role: "Padosi ({home} wala, {area})",
    avatar: "🛏️",
    colour: "#f4a261",
    sprite: NPC_SPRITES.student,
    whereHint: "{area} mein ghar ke paas, raat ko ya subah (8 baje tak). Bahar gali mein.",
    hours: { from: 19, to: 9 },
    actions: ["chat", "eat", "help"],
    lines: {
      chat: [
        "Bhai, tera charger le raha hoon. Bas 5 minute. (Teen ghante.)",
        "Aaj {aunty} ne paneer banaya. Asli paneer. Itihaas ban gaya.",
        "Tu na mera bhai hai. Sagaa wala. Bas paisa alag alag rakhenge.",
      ],
      eat: [
        "Maggi do minute mein? Bhai, {home} mein do minute matlab aadha ghanta.",
        "Rajma chawal aur IPL. Zindagi set hai.",
        "Tere saath khaana khaake lagta hai ghar pe hoon. Bas mummy ki daant missing hai.",
      ],
      help: [
        "Bhai mera Zwiggy order le aayega neeche se? Guard bhaiya phir se mana kar rahe hain.",
        "Wifi ka password badal gaya, tu {landlord} se puch ke aa na. Tu uska favourite hai.",
        "Tu na ho toh is {area} mein mera kya hota. Sach mein. (Charger wapas nahi milega.)",
      ],
    },
    price: { eat: 120 },
  },
  {
    id: "ritika",
    name: "Ritika",
    role: "Office buddy",
    avatar: "💼",
    colour: "#2a9d8f",
    sprite: NPC_SPRITES.officeWoman,
    whereHint: "Office ke andar chai point pe, din mein (10 se 7, Mon to Fri). Chai break pe milegi.",
    hours: { from: 10, to: 19 },
    weekdaysOnly: true,
    actions: ["chat", "chai", "help"],
    lines: {
      chat: [
        "Naye ho? Tip: standup mein 'blocked on dependencies' bolo. Koi nahi puchta kaunsi.",
        "Manager ne 'quick call' bola. Quick. Call. Dono jhooth.",
        "Tum na hote toh main kab ka resign kar chuki hoti. Ab bas Fridays ka intezaar.",
      ],
      chai: [
        "Chai break? Haan, 'meeting' block karte hain calendar pe.",
        "Machine wali chai ya neeche tapri? Tapri. Obviously.",
        "Teri adrak wali, meri elaichi wali. Order ho gaya, bhaiya jaante hain.",
      ],
      help: [
        "Ye Excel ka VLOOKUP dekh loge? Main toh ro dungi.",
        "Client deck mein font sab alag hain. Help? Pizza meri taraf se.",
        "Appraisal form mein tumhara naam daal diya 'helpful colleague' mein. Bas yahi kar sakti thi.",
      ],
    },
    price: { chai: 20 },
  },
  {
    id: "sameer",
    name: "Sameer",
    role: "College friend (Noida)",
    avatar: "🎓",
    colour: "#6d597a",
    sprite: NPC_SPRITES.officeGuy,
    whereHint: "Noida mein kahin bhi, shaam ko (6 se 11). Sector 18 ya 62 try karo.",
    hours: { from: 18, to: 23 },
    actions: ["chat", "eat", "help"],
    lines: {
      chat: [
        "Oye! College ke baad pehli baar? Group pe toh 'ha ha' ke alawa kuch bolta nahi.",
        "Yaar startup idea hai: chai pe subscription. Funding chahiye, tu de?",
        "Hostel ki chhat yaad hai? Ab Noida ki chhat pe wahi baatein, bas EMI ke saath.",
      ],
      eat: [
        "Chal momos. Meri taraf se. Agli baar teri taraf se. Hisaab barabar.",
        "Shawarma ya chole kulche? Dono. Diet kal se.",
        "Tu aur main, ek plate, do chamach. Sab kuch waise hi hai yaar.",
      ],
      help: [
        "Bhai shift kar raha hoon flat. Bas ek almirah hai. (Teen almirah hain.)",
        "Mera resume dekh le? Usme 'Excel expert' likha hai, tu jaanta hai sach.",
        "Tere bina ye shehar adhoora lagta hai, yaar.",
      ],
    },
    price: { eat: 180 },
  },
  {
    id: "ramesh",
    name: "Ramesh Bhaiya",
    role: "Chai-wala (gali ki tapri)",
    avatar: "☕",
    colour: "#bc6c25",
    sprite: NPC_SPRITES.hawker,
    whereHint: "Apni gali mein, subah 6 se raat 10. Tapri ke paas.",
    hours: { from: 6, to: 22 },
    actions: ["chat", "chai"],
    lines: {
      chat: [
        "Naye aaye ho mohalle mein? Achha. Chai peete raho, sab theek ho jayega.",
        "Kal aap nahi aaye, maine socha office ne pakad liya. Sahi socha?",
        "Aapki shaadi mein chai main hi banaunga. Likh ke le lo.",
      ],
      chai: [
        "Ek cutting? ₹15. Biscuit alag.",
        "Aapki wali? Kam cheeni, adrak zyada. Yaad hai mujhe.",
        "Bina bole bana di. Paisa baad mein de dena, aap apne ho.",
      ],
    },
    price: { chai: 15 },
  },
];

const byId = new Map(FRIENDS.map((f) => [f.id, f]));

export function friendById(id: string): Friend | undefined {
  return byId.get(id as FriendId);
}

/** Points each action is worth. A weekend plan kept is worth the most. */
export const ACTION_POINTS: Record<FriendAction | "plan", number> = { chat: 2, chai: 3, eat: 4, help: 6, plan: 8 };

/** Needs a chai or a meal together gives the Player. */
export const ACTION_NEEDS: Partial<Record<FriendAction, { bhookh: number; energy: number }>> = {
  chai: { bhookh: 3, energy: 12 },
  eat: { bhookh: 35, energy: 6 },
};

/** Points needed to reach each level, 0 to 5. */
export const LEVEL_POINTS = [0, 5, 15, 30, 50, 80] as const;
export const LEVEL_NAMES = ["Ajnabi", "Jaan-pehchaan", "Dost", "Pakka dost", "Jigri", "Bhai-log"] as const;

export function levelOf(points: number): number {
  let level = 0;
  for (let i = 0; i < LEVEL_POINTS.length; i++) if (points >= (LEVEL_POINTS[i] as number)) level = i;
  return level;
}

/** Points still to go for the next level, or null at the top. */
export function toNextLevel(points: number): number | null {
  const next = LEVEL_POINTS[levelOf(points) + 1];
  return next === undefined ? null : next - points;
}

/** 0 for levels 0-1, 1 for 2-3, 2 for 4-5: which line a friend says. */
export function lineBand(level: number): 0 | 1 | 2 {
  return level >= 4 ? 2 : level >= 2 ? 1 : 0;
}

export function friendLine(friend: Friend, action: FriendAction, level: number): string {
  return friend.lines[action]?.[lineBand(level)] ?? "";
}

/** Whether `hour` falls in `from`..`to`; `from > to` wraps midnight. */
export function inHours(hours: { from: number; to: number }, hour: number): boolean {
  const h = ((hour % 24) + 24) % 24;
  return hours.from < hours.to ? h >= hours.from && h < hours.to : h >= hours.from || h < hours.to;
}

/** The city a place key is in (`hub:cyber-city` is in gurugram); stations take their nearest Area's or hub's. */
export function cityOfPlace(key: string): string | null {
  const [kind, id] = key.split(":");
  if (!id) return null;
  if (kind === "hub") return ncrMap.hubs.find((h) => h.id === id)?.cityId ?? null;
  if (kind === "area") return ncrMap.areas.find((a) => a.id === id)?.cityId ?? null;
  if (kind === "station") {
    const near = [...ncrMap.hubs, ...ncrMap.areas].find((p) => p.nearestStationIds.includes(id));
    return near?.cityId ?? null;
  }
  return null;
}

/** Whether the friend is at this place at this time: their usual haunts, or a weekend outing's place. */
export function friendIsHere(friend: Friend, ctx: MeetContext): boolean {
  // On a weekend outing they are out at its place, whatever their usual haunts.
  if (onOutingHere(friend.id, ctx)) return true;
  if (!inHours(friend.hours, ctx.hour)) return false;
  if (friend.weekdaysOnly && (ctx.weekday === 0 || ctx.weekday === 6)) return false;
  const home = ctx.place === "home" || ctx.place === `area:${ctx.homeAreaId}`;
  switch (friend.id) {
    case "bunty":
    case "ramesh":
      return home;
    case "ritika":
      return ctx.place.startsWith("hub:");
    case "sameer":
      return cityOfPlace(home ? `area:${ctx.homeAreaId}` : ctx.place) === "noida";
  }
}

/** Every friend at this place now. */
export function friendsHere(ctx: MeetContext): Friend[] {
  return FRIENDS.filter((f) => friendIsHere(f, ctx));
}

/** The game week a day key belongs to, for the once-a-week favour: the day key of that week's Monday. */
export function weekKeyOf(t: { year: number; month: number; day: number }): string {
  const d = new Date(Date.UTC(t.year, t.month - 1, t.day));
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
}

/** Why an action cannot happen, or null when it can. */
export type ActionError = "not_here" | "cannot" | "already_today" | "already_this_week";

/**
 * Whether the Player can do `action` with the friend now. `done` is what the Worker stored: the
 * day key each action was last done, and the week key help was last given.
 */
export function canAct(
  friend: Friend,
  action: FriendAction,
  ctx: MeetContext,
  done: { daily: Partial<Record<FriendAction, string>>; helpedWeek: string | null },
  today: { dayKey: string; weekKey: string },
): ActionError | null {
  if (!friend.actions.includes(action)) return "cannot";
  if (!friendIsHere(friend, ctx)) return "not_here";
  if (action === "help") return done.helpedWeek === today.weekKey ? "already_this_week" : null;
  return done.daily[action] === today.dayKey ? "already_today" : null;
}
