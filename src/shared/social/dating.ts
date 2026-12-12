import { seededRng } from "../world/random";
import type { FriendId } from "./friend-ids";

/**
 * Dating, wholesome and PG: the Player opts in, meets someone through friends, at a weekend
 * outing or at the office, chats on the phone and goes on dates at real Delhi spots. An affection
 * meter (0-100) rises with good chats, dates and the odd awkward joke landing; enough of it and a
 * few dates make it "official", which Mummy picks up on in a family call. Nothing explicit, ever:
 * the funniest it gets is the bill.
 */

/** How the Player met them. Every way is opt-in: nobody is introduced until the Player says yes. */
export type MetVia = "friends" | "outing" | "office";

export type Match = {
  id: string;
  name: string;
  /** "she" or "he", for the words. */
  pronoun: "she" | "he";
  emoji: string;
  via: MetVia;
  /** For "friends": who introduces them, and the Friendship level needed with that friend. */
  introducer?: FriendId;
  /** One line on who they are. */
  about: string;
  /** The first hello. */
  hello: string;
};

export const MATCHES: readonly Match[] = [
  {
    id: "meher",
    name: "Meher",
    pronoun: "she",
    emoji: "👩🏽",
    via: "friends",
    introducer: "ritika",
    about: "Ritika ki college friend. UX designer, Rajouri Garden se, chhole-kulche ki expert.",
    hello: "Hi! Ritika ne kaha tum 'theek-thaak' ho. Uske hisaab se ye bahut bada compliment hai 😄",
  },
  {
    id: "aarav",
    name: "Aarav",
    pronoun: "he",
    emoji: "👨🏽",
    via: "friends",
    introducer: "sameer",
    about: "Sameer ka flatmate. Data analyst, Sunday ko cycling, har baat pe ek graph.",
    hello: "Hey! Sameer bolta hai tumhe bhi momos pasand hain. Ye toh compatibility ka 60% ho gaya.",
  },
  {
    id: "tara",
    name: "Tara",
    pronoun: "she",
    emoji: "👩🏻",
    via: "outing",
    about: "Weekend outing pe mili. Photographer, har jagah golden hour dhoondhti hai.",
    hello: "Tum wahi ho na jinhone mere frame mein aake peace sign kiya tha? Photo achhi aayi hai, bhej rahi hoon.",
  },
  {
    id: "kabir",
    name: "Kabir",
    pronoun: "he",
    emoji: "👨🏻",
    via: "office",
    about: "Doosri team, same floor. Pantry mein hamesha aakhri samosa le leta hai, phir sorry bolta hai.",
    hello: "Hi, pantry wala Kabir. Aaj samosa tumhare liye chhod diya tha. Kisi aur ne le liya. Sorry 😅",
  },
  {
    id: "ishita",
    name: "Ishita",
    pronoun: "she",
    emoji: "👩🏾",
    via: "office",
    about: "Finance team. Excel mein jaadu, chai mein do chammach cheeni, no regrets.",
    hello: "Hi! Expense report ke baad sabse achha kaam: kisi se baat karna jo pivot table nahi hai.",
  },
];

export function matchById(id: string): Match | undefined {
  return MATCHES.find((m) => m.id === id);
}

/** Friendship level with the introducer before they set you up. */
export const INTRO_LEVEL = 2;

/** What the Player's life must show for a way of meeting to be open. */
export type MeetFacts = { hasJob: boolean; outings: number; levels: Partial<Record<FriendId, number>> };

/** Why a match is not open yet, or null when the Player can meet them. */
export function meetBlocker(match: Match, facts: MeetFacts): "needs_job" | "needs_outing" | "needs_friend" | null {
  if (match.via === "office") return facts.hasJob ? null : "needs_job";
  if (match.via === "outing") return facts.outings > 0 ? null : "needs_outing";
  const level = match.introducer ? (facts.levels[match.introducer] ?? 0) : 0;
  return level >= INTRO_LEVEL ? null : "needs_friend";
}

export type DatingStatus = "single" | "talking" | "dating" | "official";

export type DatingState = {
  /** The Player said yes to being set up. Off by default. */
  optIn: boolean;
  match: string | null;
  status: DatingStatus;
  /** 0-100. */
  affection: number;
  dates: number;
  /** Game day keys (`y-m-d`) of the last chat and the last date: one of each a day. */
  lastChat: string | null;
  lastDate: string | null;
  /** Date spots already been to together. */
  spots: string[];
};

export const DATING_START: DatingState = {
  optIn: false,
  match: null,
  status: "single",
  affection: 0,
  dates: 0,
  lastChat: null,
  lastDate: null,
  spots: [],
};

export const AFFECTION_START = 10;
/** Affection and dates needed to ask "official?". */
export const OFFICIAL_AFFECTION = 75;
export const OFFICIAL_DATES = 3;

const clampAffection = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export function addAffection(state: DatingState, delta: number): DatingState {
  return { ...state, affection: clampAffection(state.affection + delta) };
}

export function canGoOfficial(state: DatingState): boolean {
  return state.status === "dating" && state.affection >= OFFICIAL_AFFECTION && state.dates >= OFFICIAL_DATES;
}

/** A heart meter label for the affection. */
export function affectionLabel(affection: number): string {
  if (affection >= 90) return "Dil se dil tak 💞";
  if (affection >= 75) return "Pakka pasand 💗";
  if (affection >= 50) return "Achhi bante hai 💓";
  if (affection >= 25) return "Thoda thoda 💗";
  return "Abhi jaan-pehchaan 🤝";
}

// ---- Phone chats ----

export type ChatReply = { text: string; affection: number; back: string };
export type ChatPrompt = { id: string; line: string; replies: readonly ChatReply[] };

/** Their message of the day and three ways to answer; one lands, one is fine, one is very you. */
export const CHAT_PROMPTS: readonly ChatPrompt[] = [
  {
    id: "lunch",
    line: "Lunch mein kya khaya? Main ne aaj phir rajma-chawal. Teesri baar is hafte. No regrets.",
    replies: [
      {
        text: "Rajma-chawal pe judge karne wale log hi galat hain.",
        affection: 6,
        back: "EXACTLY. Tum samajhte ho 😌",
      },
      {
        text: "Maggi. Do minute wali, chaalis minute mein bani.",
        affection: 4,
        back: "Hahaha classic. Kabhi ghar ka khilaungi/khilaunga.",
      },
      {
        text: "Salad. (Jhooth.)",
        affection: 2,
        back: "Brackets mein jhooth likhna... honest ho, mujhe pasand aaya 😂",
      },
    ],
  },
  {
    id: "metro",
    line: "Aaj metro mein kisi ne mere kandhe pe so ke poora Rajiv Chowk nikaal diya 😭",
    replies: [
      {
        text: "Matlab tum comfortable ho. Ye ek talent hai.",
        affection: 6,
        back: "Haha, main 'Metro Pillow of the Year' hoon 🏆",
      },
      {
        text: "Agli baar 'Agla station...' zor se bolna.",
        affection: 4,
        back: "Lol, try karungi/karunga. Announcement wali awaaz mein.",
      },
      {
        text: "Mere saath bhi hua. Main woh banda tha.",
        affection: 5,
        back: "NAHI 😂 Ab main tumhe dhoondhungi/dhoondhunga.",
      },
    ],
  },
  {
    id: "weekend",
    line: "Weekend plan? Mera: 12 baje tak sona, phir sochna ki 12 baje tak kyun soya.",
    replies: [
      {
        text: "Same. Phir shaam ko kahin chai pe chalein?",
        affection: 7,
        back: "Haan! Pehle so lete hain, phir chai. Priorities 😄",
      },
      {
        text: "Main toh Sunday ko kapde dhota hoon. Thrilling life.",
        affection: 3,
        back: "Washing machine wali vibe. Respect.",
      },
      { text: "Laundry, Netflix, regret. Classic.", affection: 4, back: "Holy trinity of weekends 🙏" },
    ],
  },
  {
    id: "song",
    line: "Ek gaana bhejo jo tumhe abhi suit kare. No judging. (Thoda judging.)",
    replies: [
      {
        text: "'Kabira' ka chill version. Shaam ho rahi hai.",
        affection: 6,
        back: "Uff. Achha taste hai. Note kar liya ✍️",
      },
      { text: "Bhangra remix. Har mood ke liye.", affection: 5, back: "Haha, ye energy chahiye Monday ko!" },
      { text: "Office ke Teams call ka ringtone. Dimaag mein atka hai.", affection: 3, back: "Ye toh horror hai 😭" },
    ],
  },
  {
    id: "mummy",
    line: "Meri mummy ne phir puchha 'koi hai kya'. Maine bola 'abhi naukri hai'.",
    replies: [
      {
        text: "Meri bhi! Lagta hai mummy log ka WhatsApp group hai.",
        affection: 7,
        back: "Pakka hai. Aur admin Sharma aunty hain 😂",
      },
      { text: "Sahi jawab. Naukri bhi ek relationship hai.", affection: 4, back: "Haan, toxic wali. Haha." },
      { text: "Tumne mera naam liya kya? 😏", affection: 5, back: "Abhi nahi! Pehle ek aur chai date 😌" },
    ],
  },
  {
    id: "rain",
    line: "Baarish ho rahi hai yahan. Pakode ka mann hai, par banane ka mann nahi.",
    replies: [
      { text: "Main laake doon? Kahin ke famous wale.", affection: 7, back: "Itna sweet? Okay, shortlisted ho tum 😄" },
      {
        text: "Zwiggy kar lo. Pakode aur guilt dono free delivery.",
        affection: 4,
        back: "Haha, practical. Theek hai.",
      },
      { text: "Pakode > feelings.", affection: 3, back: "Bilkul sahi. Feelings mein chutney nahi hoti." },
    ],
  },
];

/** The day's chat: one prompt, chosen by the match and the day. */
export function chatFor(matchId: string, dayKey: string): ChatPrompt {
  const rng = seededRng(`chat:${matchId}:${dayKey}`);
  return rng.pick(CHAT_PROMPTS);
}

/** Words for the match's own pronouns: "dhoondhungi/dhoondhunga" picks one. */
export function forPronoun(text: string, pronoun: Match["pronoun"]): string {
  return text.replace(/(\p{L}+)\/(\p{L}+)/gu, (_, she: string, he: string) => (pronoun === "she" ? she : he));
}

// ---- Dates ----

export type Awkward = { line: string; choices: readonly ChatReply[] };

export type DateSpot = {
  id: string;
  name: string;
  /** What they suggest. */
  ask: string;
  /** Places it happens (placeKey); `mall` means any mall with a multiplex (the movie). */
  places: readonly string[] | "mall";
  hours: { from: number; to: number };
  /** The bill for two. */
  bill: { label: string; price: number }[];
  mood: number;
  /** Energy spent (walks cost more). */
  energy: number;
  affection: number;
  scene: string;
  awkward: Awkward;
};

/** The first date is always a little awkward: this moment comes first on date one, anywhere. */
export const FIRST_DATE_AWKWARD: Awkward = {
  line: "Dono ek saath bolte ho: 'Toh...'. Phir dono ruk jaate ho. Phir dono: 'Tum bolo'.",
  choices: [
    {
      text: "Haso aur bolo: 'Okay, main bolta/bolti hoon. Toh...'",
      affection: 6,
      back: "Dono hans padte ho. Barf toot gayi ❄️",
    },
    {
      text: "Menu ko bohot dhyaan se padhne lago.",
      affection: 2,
      back: "'Menu mein kuch interesting mila?' 'Haan... paani.'",
    },
    {
      text: "Mausam ki baat karo.",
      affection: 3,
      back: "'Dilli ka mausam bhi na.' 'Haan.' Classic, par kaam kar gaya.",
    },
  ],
};

export const DATE_SPOTS: readonly DateSpot[] = [
  {
    id: "khan-market-coffee",
    name: "Coffee at Khan Market",
    ask: "Khan Market mein ek chhota sa café hai, books wala. Coffee?",
    places: ["station:khan-market"],
    hours: { from: 10, to: 22 },
    bill: [
      { label: "Cappuccino x2", price: 520 },
      { label: "Banana walnut cake", price: 290 },
    ],
    mood: 9,
    energy: 5,
    affection: 10,
    scene: "Upar wali floor, window seat. Neeche bookshop, saamne do coffee, beech mein thodi si nervousness.",
    awkward: {
      line: "Waiter poochta hai 'Oat milk chalega?' Tum dono ek doosre ko dekhte ho jaise koi exam ka sawaal ho.",
      choices: [
        { text: "'Normal doodh. Hum Dilli wale hain.'", affection: 6, back: "Woh hans ke bole: 'Mere dil ki baat.'" },
        {
          text: "'Jo ye lenge, wahi.'",
          affection: 4,
          back: "'Main bhi yahi sochne wala/wali tha.' Dono confuse, dono khush.",
        },
        {
          text: "Oat milk ki history batane lago.",
          affection: 1,
          back: "Teen minute baad: 'Wow. Okay. Interesting.' 😅",
        },
      ],
    },
  },
  {
    id: "lodhi-garden-walk",
    name: "A walk at Lodhi Garden",
    ask: "Lodhi Garden mein shaam ko walk? Gumbad, ped, aur koi uncle jo zor-zor se haste hain (laughing club).",
    places: ["station:jor-bagh", "station:khan-market", "station:jawaharlal-nehru-stadium"],
    hours: { from: 6, to: 19 },
    bill: [
      { label: "Nimbu paani x2 (gate ke bahar)", price: 60 },
      { label: "Bhutta x2", price: 80 },
    ],
    mood: 10,
    energy: 12,
    affection: 12,
    scene:
      "Bara Gumbad ke peeche suraj dhal raha hai. Laughing club ke uncle zor se 'HA HA HA' karte hain. Tum bhi has dete ho.",
    awkward: {
      line: "Ek uncle tumhe dekh ke kehte hain: 'Beta, aap dono bhi aao, laughter yoga!'",
      choices: [
        {
          text: "Join kar lo. Zor se 'HA HA HA'.",
          affection: 8,
          back: "Woh itna hase ki aankh mein paani aa gaya. Best date move.",
        },
        {
          text: "'Agli baar uncle!' bol ke tez chalo.",
          affection: 4,
          back: "'Tumne mujhe bacha liya,' woh hans ke bole.",
        },
        {
          text: "Uncle ko apna LinkedOut bhej do.",
          affection: 2,
          back: "Uncle ne accept bhi kar liya. Woh hairaan hain.",
        },
      ],
    },
  },
  {
    id: "bengali-market-chaat",
    name: "Chaat at Bengali Market",
    ask: "Bengali Market ki chaat? Golgappe ki race, jo pehle haare woh agla bill bhare.",
    places: ["station:mandi-house", "station:barakhambha-road"],
    hours: { from: 11, to: 22 },
    bill: [
      { label: "Golgappe x2 plates", price: 140 },
      { label: "Papdi chaat", price: 160 },
      { label: "Rasmalai x2", price: 180 },
    ],
    mood: 10,
    energy: 6,
    affection: 10,
    scene:
      "Mandi House ke theatre walon ki bheed, aur Bengali Market ki chaat ki khushboo. Bhaiya golgappe bhar raha hai, tum gin rahe ho.",
    awkward: {
      line: "Golgappa phoot jaata hai. Paani seedha shirt pe. Dono chup.",
      choices: [
        {
          text: "'Ye mera style statement hai.'",
          affection: 7,
          back: "Woh itna hase ki unka golgappa bhi phoot gaya. Ab barabar.",
        },
        {
          text: "Tissue maango, gambhir chehra.",
          affection: 3,
          back: "Bhaiya: 'Hota hai, hota hai.' Bhaiya ne situation sambhaal li.",
        },
        { text: "Unko blame karo.", affection: 1, back: "'Maine kya kiya?!' Phir bhi hans rahe hain. Bach gaye." },
      ],
    },
  },
  {
    id: "mall-movie",
    name: "A movie at the mall",
    ask: "Movie chalein? Mall wala multiplex. Popcorn main lunga/lungi, seat tum chuno.",
    places: "mall",
    hours: { from: 10, to: 23 },
    bill: [
      { label: "Tickets x2 (prime row)", price: 640 },
      { label: "Popcorn combo (large, kyunki date hai)", price: 520 },
    ],
    mood: 9,
    energy: 4,
    affection: 9,
    scene:
      "Lights dim. Ads khatam hi nahi ho rahe. Popcorn beech mein, haath ek saath popcorn mein jaate hain. Dono 'sorry' bolte ho.",
    awkward: {
      line: "Interval mein lights on. Pata chalta hai tum dono ne alag-alag film ke liye rona shuru kiya tha.",
      choices: [
        {
          text: "'Main emotional insaan hoon. Ads pe bhi rota/roti hoon.'",
          affection: 7,
          back: "'Same! Woh insurance wala ad...' Ab tum dono ka inside joke hai.",
        },
        {
          text: "'Aankh mein popcorn gaya tha.'",
          affection: 3,
          back: "'Haan, haan.' Dono jaante hain ye jhooth hai. Cute jhooth.",
        },
        {
          text: "Film ka ending spoil kar do.",
          affection: 0,
          back: "'...Tumne abhi kya kiya.' Second half bahut shaant tha 😬",
        },
      ],
    },
  },
  {
    id: "majnu-ka-tilla-momos",
    name: "Momos at Majnu ka Tilla",
    ask: "Majnu ka Tilla? Momos, laphing, aur woh café jahan se Yamuna dikhti hai.",
    places: ["station:vidhan-sabha"],
    hours: { from: 12, to: 22 },
    bill: [
      { label: "Steamed momos x2 plates", price: 280 },
      { label: "Laphing", price: 90 },
      { label: "Butter tea x2", price: 160 },
    ],
    mood: 10,
    energy: 8,
    affection: 11,
    scene: "Prayer flags hawa mein, galiyon mein momos ki bhaap. Rooftop café se Yamuna ka ek tukda dikhta hai.",
    awkward: {
      line: "Laphing itni teekhi hai ki tumhari aankh se aansu aa gaye. Woh bohot gambhir hoke poochte hain: 'Tum theek ho?'",
      choices: [
        {
          text: "'Ye khushi ke aansu hain. Tumhare saath hoon na.'",
          affection: 8,
          back: "Woh sharma ke has diye. Phir unki bhi aankh mein paani. Laphing ka kamaal.",
        },
        {
          text: "Butter tea ek saans mein pee jao.",
          affection: 4,
          back: "Namkeen chai. Ab tumhara chehra dekhne layak hai. Woh hans rahe hain.",
        },
        {
          text: "'Main bilkul theek hoon' (rote hue).",
          affection: 5,
          back: "'Haan, dikh raha hai.' Tissue aage badha diya. Sweet.",
        },
      ],
    },
  },
];

export function dateSpotById(id: string): DateSpot | undefined {
  return DATE_SPOTS.find((s) => s.id === id);
}

export function dateBill(spot: Pick<DateSpot, "bill">): number {
  return spot.bill.reduce((n, i) => n + i.price, 0);
}

/** "split": aadha-aadha by UPI. "treat": the Player pays the whole bill (a small affection bonus). */
export type BillChoice = "split" | "treat";
export const TREAT_AFFECTION = 3;

export function playerPays(spot: Pick<DateSpot, "bill">, bill: BillChoice): number {
  const total = dateBill(spot);
  return bill === "treat" ? total : Math.ceil(total / 2);
}

/** The awkward moments on this date, in order: the first-date one opens date number one. */
export function awkwardMoments(spot: DateSpot, datesBefore: number): Awkward[] {
  return datesBefore === 0 ? [FIRST_DATE_AWKWARD, spot.awkward] : [spot.awkward];
}

export type DateOutcome = {
  affection: number;
  mood: number;
  pays: number;
  replies: string[];
};

/**
 * A date's outcome from the choices made in its awkward moments (indices, one per moment; a
 * missing or bad index counts as the middle choice). A spot they have been to before lifts a bit
 * less; treating them adds a little.
 */
export function playDate(
  spot: DateSpot,
  state: DatingState,
  answers: readonly number[],
  bill: BillChoice,
): DateOutcome {
  const moments = awkwardMoments(spot, state.dates);
  let affection = state.spots.includes(spot.id) ? Math.round(spot.affection / 2) : spot.affection;
  const replies: string[] = [];
  moments.forEach((m, i) => {
    const choice = m.choices[answers[i] ?? 1] ?? m.choices[1] ?? m.choices[0];
    if (!choice) return;
    affection += choice.affection;
    replies.push(choice.back);
  });
  if (bill === "treat") affection += TREAT_AFFECTION;
  return { affection, mood: spot.mood, pays: playerPays(spot, bill), replies };
}

/** The state after a date on `dayKey`. A first date turns "talking" into "dating". */
export function afterDate(state: DatingState, spot: DateSpot, outcome: DateOutcome, dayKey: string): DatingState {
  return {
    ...addAffection(state, outcome.affection),
    status: state.status === "talking" ? "dating" : state.status,
    dates: state.dates + 1,
    lastDate: dayKey,
    spots: state.spots.includes(spot.id) ? state.spots : [...state.spots, spot.id],
  };
}

/** The mood lift of making it official. */
export const OFFICIAL_MOOD = 12;
