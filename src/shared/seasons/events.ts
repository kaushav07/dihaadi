import { seededRng } from "../world/random";
import { NPC_SPRITES, T } from "../world/tiles";
import type { GameDay } from "./weather";

/**
 * Little things that happen in a street: a baraat, a VIP convoy, a match on the dhaba's big
 * screen, a dharna at Jantar Mantar, a magician, a kirtan, a cow parked in the road. Which one
 * (if any) is a pure function of the place, the game day and the hour, so everyone in that
 * street at that hour sees the same thing.
 */
export type StreetEventId = "baraat" | "vip-convoy" | "cricket" | "dharna" | "magician" | "kirtan" | "cow";

export const STREET_EVENT_IDS: readonly StreetEventId[] = [
  "baraat",
  "vip-convoy",
  "cricket",
  "dharna",
  "magician",
  "kirtan",
  "cow",
];

export function isStreetEventId(s: string): s is StreetEventId {
  return (STREET_EVENT_IDS as readonly string[]).includes(s);
}

/** Someone taking part: who they look like, what they are called and what they say. */
export type CastMember = { sprite: number; name: string; lines: string[]; pose?: "sit" };

export type StreetEvent = {
  id: StreetEventId;
  name: string;
  emoji: string;
  /** The toast on arriving while it is on. */
  announce: string;
  cast: CastMember[];
  /** Tiles set beside the cast, in a row. */
  props: number[];
  /** Hours it can happen in: from (inclusive) to (exclusive). */
  hours: [number, number];
  /** Holds up the traffic: no auto can leave while it is on. */
  holdsTraffic?: boolean;
  /** The Player can join in (dance with the baraat). */
  joinable?: boolean;
};

const S = NPC_SPRITES;

export const STREET_EVENTS: Record<StreetEventId, StreetEvent> = {
  baraat: {
    id: "baraat",
    name: "Baraat",
    emoji: "🎺",
    announce: "Baraat aa rahi hai! Band baaja, ghodi, aur road poora block.",
    cast: [
      {
        sprite: S.officeGuy,
        name: "Dulha Raja",
        lines: [
          "Bhai, ghodi se utarna mana hai. Mummy ka order.",
          "Sehra itna bhaari hai, kuch dikh nahi raha. Tum kaun ho?",
        ],
      },
      {
        sprite: S.uncle,
        name: "Fufaji",
        lines: [
          "Kisi ne mujhe poocha hi nahi! Main naraz hoon. (Nachega zaroor.)",
          "Aao beta, nacho! Shaadi mein sab apne hain.",
        ],
      },
      {
        sprite: S.aunty,
        name: "Mamiji",
        lines: ["Nagin dance aata hai? Aaj dikhao!", "Mere bhatije ki shaadi hai, aaj koi nahi rukega!"],
      },
      {
        sprite: S.student,
        name: "Band Master",
        lines: ["Aaj mere yaar ki shaadi hai! Dhol tight!", "Farmaish? 'Ye desh hai veer jawanon ka' toh bajega hi."],
      },
    ],
    props: [T.ghodi, T.bandBaaja],
    hours: [18, 24],
    joinable: true,
  },
  "vip-convoy": {
    id: "vip-convoy",
    name: "VIP Convoy",
    emoji: "🚨",
    announce: "VIP convoy guzar raha hai. Traffic thoda ruka hua hai, autos bhi.",
    cast: [
      {
        sprite: S.guard,
        name: "Traffic Hawaldar",
        lines: [
          "Bas paanch minute, sahab ka convoy nikal raha hai.",
          "Auto? Abhi nahi. Convoy ke baad. Thoda dhairya rakho.",
        ],
      },
      {
        sprite: S.guard,
        name: "Security Wala",
        lines: ["Line ke peeche rahiye. Photo mat lijiye, please.", "Kaun hain andar? Hum bhi nahi jaante, sach mein."],
      },
    ],
    props: [T.barricade, T.convoyFront, T.convoyBack, T.barricade],
    hours: [8, 21],
    holdsTraffic: true,
  },
  cricket: {
    id: "cricket",
    name: "India ka match",
    emoji: "🏏",
    announce: "Dhabe pe big screen lagi hai: India ka match! Pura mohalla wahin hai.",
    cast: [
      {
        sprite: S.uncle,
        name: "Dhaba Uncle",
        lines: ["Aao, baitho, chai lo. Last over chal raha hai!", "Paratha baad mein, pehle ye over."],
      },
      {
        sprite: S.kid,
        name: "Chhotu Fan",
        lines: ["SIXXXX! Dekha? Dekha?!", "Agar India jeeta toh main kal school nahi jaunga. Logic hai."],
      },
      {
        sprite: S.officeGuy,
        name: "WFH Wala",
        lines: [
          "Laptop khula hai, camera band hai. Match chal raha hai.",
          "Required run rate 9 hai. Mera bhi BP 9 hai.",
        ],
      },
    ],
    props: [T.bigScreenLeft, T.bigScreenRight],
    hours: [14, 24],
  },
  dharna: {
    id: "dharna",
    name: "Jantar Mantar dharna",
    emoji: "🪧",
    announce: "Jantar Mantar pe shaantipoorn dharna chal raha hai. Dariyan bichhi hain, chai baant rahe hain.",
    cast: [
      {
        sprite: S.uncle,
        name: "Dharna Uncle",
        lines: [
          "Shaanti se baithe hain, beta. Chai piyoge?",
          "Humari maang: park mein jhoole theek karo. Bas itni si.",
        ],
        pose: "sit",
      },
      {
        sprite: S.aunty,
        name: "Dharna Aunty",
        lines: [
          "Nara yaad hai? 'Jhoola do, jhoola do!' Achha, dheere se bolo.",
          "Teen din se baithe hain, ghar se parathe aate hain.",
        ],
        pose: "sit",
      },
      {
        sprite: S.student,
        name: "Poster Wala",
        lines: [
          "Poster maine banaya hai. Spelling check ki hai, do baar.",
          "Hum toh sirf apni baat rakhne aaye hain. Shaam ko ghar.",
        ],
      },
    ],
    props: [T.dharnaBanner],
    hours: [10, 17],
  },
  magician: {
    id: "magician",
    name: "Jaadugar",
    emoji: "🎩",
    announce: "Sadak pe jaadugar ka khel! Bheed lag gayi hai.",
    cast: [
      {
        sprite: S.hawker,
        name: "Jaadugar Jaggu",
        lines: [
          "Ek patta socho. Socha? Paan ka ghulaam! ...Nahi? Achha, chidi ki rani.",
          "Ye sikka gayab! Aur ye raha... tumhare kaan ke peeche.",
          "Rumaal se kabootar nikaalunga. Aaj kabootar chhutti pe hai.",
        ],
      },
      {
        sprite: S.kid,
        name: "Bachcha",
        lines: ["Phir se dikhao! Phir se!", "Mujhe pata hai wo sikka aasteen mein hai. Shh."],
      },
    ],
    props: [T.magicTable],
    hours: [11, 20],
  },
  kirtan: {
    id: "kirtan",
    name: "Kirtan",
    emoji: "🎶",
    announce: "Subah ki prabhat pheri: kirtan gaate hue log mohalle se guzar rahe hain.",
    cast: [
      {
        sprite: S.priest,
        name: "Kirtan Wale Baba",
        lines: ["Radhe Radhe! Aao, ek bhajan saath mein.", "Dholak ki taal pe sab ek. Subah ka sabse achha alarm."],
      },
      {
        sprite: S.aunty,
        name: "Bhajan Mandali Aunty",
        lines: ["Prasad lo beta, halwa hai.", "Har subah isi raaste se nikalte hain. Paani ki bottle laaye ho?"],
      },
    ],
    props: [T.kirtanFlag],
    hours: [5, 9],
  },
  cow: {
    id: "cow",
    name: "Gaumata ka parking",
    emoji: "🐄",
    announce: "Beech sadak pe gaay baithi hai. Traffic uske hisaab se chal raha hai.",
    cast: [
      { sprite: S.cow, name: "Gaumata", lines: ["Moooo. (Main yahin theek hoon, tum ghoom ke jao.)"], pose: "sit" },
    ],
    props: [],
    hours: [6, 22],
  },
};

/** Where the dharnas happen: the streets round Jantar Mantar. */
export const JANTAR_MANTAR = ["station:patel-chowk", "station:janpath", "hub:connaught-place"];
/** Lutyens' Delhi and round it, where convoys run. */
const CONVOY_ROUTES = new Set([
  ...JANTAR_MANTAR,
  "station:central-secretariat",
  "station:khan-market",
  "station:rajiv-chowk",
  "station:mandi-house",
  "hub:ito",
  "station:ito",
]);

/** Shaadi season: no baraats in the monsoon months. */
const WEDDING_MONTHS = new Set([1, 2, 3, 4, 5, 6, 10, 11, 12]);

/** Whether India plays today: the same match on every dhaba's screen. */
export function matchDay(d: GameDay): boolean {
  return seededRng(`match:${d.year}-${d.month}-${d.day}`).chance(0.3);
}

/** The events that could happen at a place at an hour, with how likely each is relative to the others. */
export function possibleEvents(placeKey: string, d: GameDay, hour: number): [StreetEventId, number][] {
  const h = Math.floor(((hour % 24) + 24) % 24);
  const out: [StreetEventId, number][] = [];
  for (const id of STREET_EVENT_IDS) {
    const e = STREET_EVENTS[id];
    if (h < e.hours[0] || h >= e.hours[1]) continue;
    if (id === "dharna" && !JANTAR_MANTAR.includes(placeKey)) continue;
    if (id === "vip-convoy" && !CONVOY_ROUTES.has(placeKey)) continue;
    if (id === "baraat" && !WEDDING_MONTHS.has(d.month)) continue;
    if (id === "cricket" && !matchDay(d)) continue;
    const weight = id === "dharna" ? 4 : id === "cow" ? 2 : id === "cricket" ? 3 : 1;
    out.push([id, weight]);
  }
  return out;
}

/** How often a street has something going on in an hour. */
export const EVENT_CHANCE = 0.35;

/** The event in a street at an hour, or null for an ordinary hour. */
export function streetEventAt(placeKey: string, d: GameDay, hour: number): StreetEvent | null {
  const h = Math.floor(((hour % 24) + 24) % 24);
  const rng = seededRng(`event:${placeKey}:${d.year}-${d.month}-${d.day}:${h}`);
  if (!rng.chance(EVENT_CHANCE)) return null;
  const options = possibleEvents(placeKey, d, h);
  const total = options.reduce((n, [, w]) => n + w, 0);
  if (total === 0) return null;
  let roll = rng.next() * total;
  for (const [id, w] of options) {
    roll -= w;
    if (roll < 0) return STREET_EVENTS[id];
  }
  return STREET_EVENTS[(options[options.length - 1] as [StreetEventId, number])[0]];
}

/** Dancing with a baraat: a few World Clock minutes and a happy Player. */
export const BARAAT_DANCE = {
  /** How long the mood lasts, in World Clock hours. */
  moodHours: 3,
  lines: [
    "Tunak tunak tun! Aap toh chha gaye!",
    "Nagin dance ho gaya. Fufaji bhi khush ho gaye, pehli baar.",
    "Kisi ne note uda diya, kisi ne aapki video bana li. Viral pakka.",
  ],
} as const;
