import { seededRng } from "../world/random";
import { FRIEND_IDS, type FriendId } from "./friend-ids";

/**
 * Shaadi season. A friend's or a cousin's wedding invite lands on WhatsUpp a couple of weeks
 * ahead (Nov-Feb, plus a few auspicious muhurat days in late April and May), with a date and a
 * venue: a farmhouse in Chhatarpur or a banquet hall in Rajouri Garden. The Player says yes,
 * sorts an outfit (their own wedding wear from the bazaar, or a rented one), puts shagun in an
 * envelope, and turns up on the night: baraat dhol, the buffet, the relatives' questions, photos,
 * and home late and tired. Saying no, or not turning up, costs a little Friendship.
 * Pure: invites are worked out from the Player id and the season, the Worker checks everything.
 */

export type Ymd = { year: number; month: number; day: number };

/** Whole days since 1970 for a calendar date (the game calendar is the Gregorian one). */
export function ordinal(d: Ymd): number {
  return Date.UTC(d.year, d.month - 1, d.day) / 86_400_000;
}

function fromOrdinal(n: number): Ymd {
  const d = new Date(n * 86_400_000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** Auspicious muhurat days outside the winter season (month → days). */
export const MUHURAT_DAYS: Readonly<Record<number, readonly number[]>> = {
  4: [26, 28, 30],
  5: [4, 8, 12, 17],
};

/** Shaadi season: November to February, and the muhurat days. */
export function isWeddingDay(d: Ymd): boolean {
  if (d.month >= 11 || d.month <= 2) return true;
  return MUHURAT_DAYS[d.month]?.includes(d.day) ?? false;
}

export type Venue = { id: string; name: string; area: string; place: string };

/** Generic names, real neighbourhoods. */
export const VENUES: readonly Venue[] = [
  { id: "chhatarpur", name: "Shubh Mangal Farms", area: "Chhatarpur", place: "station:chhatarpur" },
  { id: "rajouri", name: "Royal Rasoi Banquet Hall", area: "Rajouri Garden", place: "station:rajouri-garden" },
];

export type Host = FriendId | "cousin";

export type Invite = {
  id: string;
  host: Host;
  /** Who sends it on WhatsUpp. */
  from: string;
  couple: string;
  venue: Venue;
  date: Ymd;
  /** Game hours of the night: 19:00 until midnight. */
  hours: { from: number; to: number };
  card: string;
};

export const WEDDING_HOURS = { from: 19, to: 24 } as const;
/** Game days before the wedding that the invite arrives. */
export const INVITE_LEAD_DAYS = 14;

const COUPLES: readonly string[] = [
  "Rohan weds Simran",
  "Aditya weds Pooja",
  "Karan weds Neha",
  "Vikram weds Anjali",
  "Siddharth weds Riya",
  "Manish weds Komal",
  "Nikhil weds Shreya",
];

const COUSINS: readonly string[] = ["Pinky Didi", "Bittu Bhaiya", "Chinki", "Golu Bhaiya", "Dolly Didi"];

const FRIEND_NAMES: Record<FriendId, string> = {
  bunty: "Bunty",
  ritika: "Ritika",
  sameer: "Sameer",
  ramesh: "Ramesh Bhaiya",
};

function cardText(host: Host, from: string, couple: string, venue: Venue, date: Ymd): string {
  const when = `${date.day}/${date.month}/${date.year}`;
  const who =
    host === "cousin"
      ? `${from} ki shaadi hai! Mummy ne bola tumhe personally invite karna hai, warna naraaz.`
      : host === "ramesh"
        ? "Beta, bhatije ki shaadi hai. Aana zaroor, chai ki dukaan us din band."
        : `Bhai/behen, ${couple.split(" weds ")[0]} ki shaadi hai, mera sabse purana dost. Tu nahi aaya toh dosti khatam (mazaak). (Nahi.)`;
  return `💌 ${couple}\n📅 ${when}, 7 baje se\n📍 ${venue.name}, ${venue.area}\n\n${who} Shagun ke saath aashirwaad dena 🙏`;
}

/**
 * The season a date belongs to, by its start year: winter Nov(Y)-Feb(Y+1) is "Y-winter", the
 * summer muhurat days are "Y-summer".
 */
function invitesForSeason(playerId: string, key: string): Invite[] {
  const rng = seededRng(`wedding:${playerId}:${key}`);
  const [y, kind] = key.split("-") as [string, "winter" | "summer"];
  const year = Number(y);
  const make = (k: number, host: Host, date: Ymd): Invite => {
    const venue = rng.pick(VENUES);
    const couple = rng.pick(COUPLES);
    const from = host === "cousin" ? rng.pick(COUSINS) : FRIEND_NAMES[host];
    return {
      id: `w:${key}:${k}`,
      host,
      from,
      couple: host === "cousin" ? `${from}'s wedding: ${couple}` : couple,
      venue,
      date,
      hours: WEDDING_HOURS,
      card: cardText(host, from, couple, venue, date),
    };
  };
  if (kind === "summer") {
    const month = rng.pick([4, 5]);
    const day = rng.pick(MUHURAT_DAYS[month] ?? [28]);
    return [make(0, rng.pick(FRIEND_IDS), { year, month, day })];
  }
  // Winter: a cousin's in Nov-Dec and a friend's in Jan-Feb.
  const cousinMonth = rng.pick([11, 12]);
  const friendMonth = rng.pick([1, 2]);
  return [
    make(0, "cousin", { year, month: cousinMonth, day: rng.int(3, 27) }),
    make(1, rng.pick(FRIEND_IDS), { year: year + 1, month: friendMonth, day: rng.int(3, 26) }),
  ];
}

function seasonsAround(today: Ymd): string[] {
  const y = today.year;
  return [`${y - 1}-winter`, `${y}-summer`, `${y}-winter`];
}

/** Every invite whose wedding is in the seasons around `today`, by date. */
export function invitesAround(playerId: string, today: Ymd): Invite[] {
  return seasonsAround(today)
    .flatMap((k) => invitesForSeason(playerId, k))
    .sort((a, b) => ordinal(a.date) - ordinal(b.date));
}

/**
 * The invites the Player can see today: arrived (two weeks before) and not more than `keepDays`
 * after the night, from hosts they know (a friend at level 1+; cousins always).
 */
export function invitesOn(
  playerId: string,
  today: Ymd,
  levels: Partial<Record<FriendId, number>>,
  keepDays = 7,
): Invite[] {
  const t = ordinal(today);
  return invitesAround(playerId, today).filter((i) => {
    const d = ordinal(i.date);
    if (t < d - INVITE_LEAD_DAYS || t > d + keepDays) return false;
    return i.host === "cousin" || (levels[i.host] ?? 0) >= 1;
  });
}

export function inviteById(playerId: string, id: string, today: Ymd): Invite | undefined {
  return invitesAround(playerId, today).find((i) => i.id === id);
}

/** The day the invite arrives. */
export function inviteArrives(invite: Invite): Ymd {
  return fromOrdinal(ordinal(invite.date) - INVITE_LEAD_DAYS);
}

export type Rsvp = {
  going: boolean;
  /** "own": wedding wear from the bag; "rented": from a Karol Bagh / Lajpat rental shop. */
  outfit: "own" | "rented" | null;
  shagun: number;
  attended: boolean;
  /** The Friendship cost of skipping has been taken (once). */
  settled: boolean;
};

export const RSVP_START: Rsvp = { going: false, outfit: null, shagun: 0, attended: false, settled: false };

/** Shagun amounts: always ending in 1, for luck. */
export const SHAGUN_AMOUNTS = [501, 1_100, 2_100] as const;
export const ENVELOPE_PRICE = 20;
/** Renting a sherwani or lehenga for a night in Karol Bagh / Lajpat Nagar. */
export const OUTFIT_RENT = 1_500;
/** Catalog items that count as wedding wear in the bag (bought at the bazaar or the mall). */
export const WEDDING_WEAR = ["wedding-lehenga", "sherwani", "mall-sherwani", "mall-kurta-set", "manyavar-kurta"];

/** Friendship lost for saying no, and for saying yes then not turning up. */
export const DECLINE_POINTS = 3;
export const NO_SHOW_POINTS = 6;
/** Friendship gained with a friend host for being there. */
export const ATTEND_POINTS = 8;

/** Where the Player stands with a wedding on `today`. */
export function weddingPhase(invite: Invite, today: Ymd): "upcoming" | "tonight" | "over" {
  const t = ordinal(today);
  const d = ordinal(invite.date);
  return t < d ? "upcoming" : t === d ? "tonight" : "over";
}

/**
 * The Friendship cost an invite's skip owes once the night is over, or null if nothing is owed:
 * attended, already settled, or a cousin's (family forgives; Mummy just sighs).
 */
export function skipCost(invite: Invite, rsvp: Rsvp | undefined, today: Ymd): number | null {
  if (invite.host === "cousin") return null;
  if (weddingPhase(invite, today) !== "over") return null;
  if (rsvp?.attended || rsvp?.settled) return null;
  return rsvp?.going ? NO_SHOW_POINTS : DECLINE_POINTS;
}

// ---- The night ----

/** The dhol beat: the client plays a beat this many ms apart; taps within the window are hits. */
export const DHOL_BEAT_MS = 500;
export const DHOL_BEATS = 16;
export const DHOL_WINDOW_MS = 120;

/**
 * Hits in the dhol mini-game: taps (ms since the beat started) within the window of a beat, each
 * beat counted once. The client plays it; the server scores the taps with the same function.
 */
export function dholHits(taps: readonly number[]): number {
  const hit = new Set<number>();
  for (const t of taps) {
    const beat = Math.round(t / DHOL_BEAT_MS);
    if (beat < 0 || beat >= DHOL_BEATS) continue;
    if (Math.abs(t - beat * DHOL_BEAT_MS) <= DHOL_WINDOW_MS) hit.add(beat);
  }
  return hit.size;
}

export function dholLabel(hits: number): string {
  if (hits >= 14) return "Baraat ke star! Dholwala ne tumhe 100 ka note de diya. Ulta.";
  if (hits >= 9) return "Nagin dance bhi, bhangra bhi. Chacha ji impressed.";
  if (hits >= 4) return "Thoda bahut naache. Kisi ne video nahi banaya. Shukr hai.";
  return "Tum side mein khade hoke taali bajate rahe. Bhi zaroori kaam hai.";
}

export type RelativeQuestion = {
  who: string;
  line: string;
  choices: readonly { text: string; mood: number; back: string }[];
};

/** The classics. Every answer is fine; some are funnier. */
export const RELATIVE_QUESTIONS: readonly RelativeQuestion[] = [
  {
    who: "Bua ji",
    line: "Arre beta! Kitne bade ho gaye. Shaadi kab karoge?",
    choices: [
      {
        text: "Aapki tarah koi mile toh turant, Bua ji!",
        mood: 4,
        back: "Bua ji sharma ke chali gayi. Mission successful.",
      },
      { text: "Pehle promotion, phir shaadi.", mood: 2, back: "'Achha achha, naukri pakki hai na?' Haan Bua ji." },
      {
        text: "Jab aap biryani ka recipe batayengi.",
        mood: 3,
        back: "'Ye kaisi shart hai?' Bua ji ab confused hain. Bach gaye.",
      },
    ],
  },
  {
    who: "Mama ji",
    line: "Aur beta, package kitna hai? Sharma ji ka beta toh Bangalore mein crore kamaa raha hai.",
    choices: [
      {
        text: "Mama ji, 'competitive' hai. HR ne yahi bola.",
        mood: 3,
        back: "Mama ji ne sar hilaaya jaise samajh gaye. Nahi samjhe.",
      },
      { text: "Itna ki aaj buffet do baar khaunga.", mood: 4, back: "Mama ji hans pade aur plate pakda di. Respect." },
      {
        text: "Sharma ji ka beta mera dost hai. Woh bhi EMI pe hai.",
        mood: 2,
        back: "Mama ji ne topic badal diya. Victory.",
      },
    ],
  },
  {
    who: "Chachi ji",
    line: "Itne patle kyun ho gaye? Dilli mein khaana nahi milta kya?",
    choices: [
      {
        text: "Isliye toh aaya hoon, Chachi ji! Buffet kidhar hai?",
        mood: 4,
        back: "Chachi ji ne khud plate bhar di. Teen gulab jamun.",
      },
      { text: "Gym jaata hoon. (Do baar gaya.)", mood: 2, back: "'Gym-vym chhodo, ghee khao.' Advice noted." },
      { text: "Mummy ko mat batana, please.", mood: 3, back: "'Main toh abhi phone karti hoon.' Uh oh. Pyaar se." },
    ],
  },
];

/** The relative who asks tonight (one per wedding). */
export function relativeFor(invite: Invite): RelativeQuestion {
  const rng = seededRng(`relative:${invite.id}`);
  return rng.pick(RELATIVE_QUESTIONS);
}

export const PHOTO_CAPTIONS: readonly string[] = [
  "Stage pe couple ke saath: tumhari aankhen band, sab ki khuli.",
  "Dhol ke saath bhangra: blur, par energy saaf dikhti hai.",
  "Buffet line ki selfie: plate mein teen tarah ka paneer.",
  "Group photo: photographer ne 'thoda left' 14 baar bola.",
];

/** What the night does: mood, a full belly, tired legs, and the Friendship for a friend's wedding. */
export type NightOutcome = {
  mood: number;
  bhookh: number;
  energy: number;
  points: number;
  hits: number;
  dhol: string;
  relative: { who: string; line: string; answer: string; back: string };
  outfitLine: string;
  shagunLine: string;
  photos: string[];
};

export const BUFFET_BHOOKH = 60;
/** Getting home at 1 AM after dancing. */
export const NIGHT_ENERGY = -30;

export function playNight(invite: Invite, rsvp: Rsvp, taps: readonly number[], answer: number): NightOutcome {
  const hits = dholHits(taps);
  const q = relativeFor(invite);
  const choice = q.choices[answer] ?? q.choices[0];
  if (!choice) throw new Error("no choices");
  const dressed = rsvp.outfit !== null;
  const mood = 8 + Math.floor(hits / 3) + choice.mood + (dressed ? 3 : -2) + (rsvp.shagun > 0 ? 2 : -2);
  const rng = seededRng(`photos:${invite.id}`);
  return {
    mood,
    bhookh: BUFFET_BHOOKH,
    energy: NIGHT_ENERGY,
    points: invite.host === "cousin" ? 0 : ATTEND_POINTS,
    hits,
    dhol: dholLabel(hits),
    relative: { who: q.who, line: q.line, answer: choice.text, back: choice.back },
    outfitLine: dressed
      ? rsvp.outfit === "own"
        ? "Apni sherwani/lehenga mein tum ekdum hero lag rahe ho. Teen aunties ne 'kahan se li' poocha."
        : "Kiraye ki outfit, par fitting perfect. Kisi ko pata nahi chala. (Tag andar daba diya.)"
      : "Office wale kapdon mein aa gaye. Ek uncle ne tumhe caterer samajh ke paani maanga.",
    shagunLine:
      rsvp.shagun > 0
        ? `Lifafa diya: ₹${rsvp.shagun.toLocaleString("en-IN")}. Couple ne pair chhuye, tumne aashirwaad diya.`
        : "Shagun bhool gaye! Stage pe khaali haath. Agli baar lifafa pehle.",
    photos: rng.shuffle(PHOTO_CAPTIONS).slice(0, 3),
  };
}
