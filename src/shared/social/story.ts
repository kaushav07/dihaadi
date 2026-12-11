/**
 * The main story: from a fresher in a Noida Sector 62 PG to a team lead at Cyber City, in eight
 * chapters. Each chapter opens with a short scene and has a goal; the next one opens once the
 * goal is met and claimed.
 *
 * Goals are gated on {@link StoryFacts}: numbers the Worker reads about the Life. Systems that do
 * not exist yet (appraisals, moving house, promotions) have a fact name already; until a system
 * provides it, it reads as 0 and the chapter's fallback (days worked, savings) opens the gate.
 * To extend: add the fact here, then a provider in `src/worker/story/facts.ts`.
 */
export type StoryFacts = {
  /** 1 while the Player has a Job. */
  hasJob: number;
  /** Workdays marked present, all time. */
  daysWorked: number;
  /** Pay days with money in hand. */
  salaries: number;
  bankBalance: number;
  /** Jobs left for another (job history rows). */
  jobSwitches: number;
  /** Distinct stations, hubs and Areas stood in. */
  placesVisited: number;
  /** Distinct "Dilli ka Khana" dishes eaten. */
  dishesEaten: number;
  /** Highest Friendship level with anyone. */
  bestFriendLevel: number;
  /** 1 once the Player has stood in Cyber City. */
  cyberCityVisits: number;
  /** Provided by later systems; 0 until then. */
  appraisals: number;
  houseMoves: number;
  promotions: number;
};

export type StoryFact = keyof StoryFacts;

export const STORY_FACTS: readonly StoryFact[] = [
  "hasJob",
  "daysWorked",
  "salaries",
  "bankBalance",
  "jobSwitches",
  "placesVisited",
  "dishesEaten",
  "bestFriendLevel",
  "cyberCityVisits",
  "appraisals",
  "houseMoves",
  "promotions",
];

/** A fact reaching a number. */
export type Gate = { fact: StoryFact; atLeast: number };

/** A goal: every group must be met, and a group is met when any one of its gates is. */
export type Goal = { text: string; all: readonly (readonly Gate[])[] };

export type SceneLine = { who: string; text: string };

export type Chapter = {
  n: number;
  title: string;
  /** Where it happens, for the header. */
  where: string;
  scene: readonly SceneLine[];
  goal: Goal;
  reward: number;
  /** The line when the chapter is done. */
  outro: string;
};

export const CHAPTERS: readonly Chapter[] = [
  {
    n: 1,
    title: "Sector 62 ka PG",
    where: "Noida Sector 62",
    scene: [
      { who: "PG Aunty", text: "Beta, khaana 8 baje, gate 11 baje band. Aur geyser 10 minute se zyada nahi." },
      { who: "Bunty", text: "Tu naya roommate? Main Bunty. Tera wala bed khidki ke paas hai. Khidki band nahi hoti." },
      { who: "You", text: "Ghar se itni door... chalo. Dilli, aa gaya main. (Noida. Technically.)" },
    ],
    goal: {
      text: "Bunty ya kisi dost se dosti karo (Jaan-pehchaan tak).",
      all: [[{ fact: "bestFriendLevel", atLeast: 1 }]],
    },
    reward: 200,
    outro: "Ek dost ban gaya. PG ab thoda ghar jaisa lagta hai. Thoda.",
  },
  {
    n: 2,
    title: "Offer Letter",
    where: "LinkedOut",
    scene: [
      { who: "Mummy", text: "Beta naukri lagi? Sharma ji ka beta toh Bangalore mein hai." },
      { who: "Bunty", text: "LinkedOut pe 'Open to Work' laga de. Aur 'passionate' likh de, HR ko pasand hai." },
    ],
    goal: { text: "Pehli naukri pakdo.", all: [[{ fact: "hasJob", atLeast: 1 }]] },
    reward: 300,
    outro: "Offer letter aa gaya! Mummy ne poore khaandan ko forward kar diya.",
  },
  {
    n: 3,
    title: "Pehli Salary",
    where: "Office",
    scene: [
      { who: "Ritika", text: "Pehli salary ka plan? Rule hai: aadhi ghar, aadhi party, baaki EMI." },
      { who: "You", text: "Baaki kya bachega?" },
      { who: "Ritika", text: "Experience." },
    ],
    goal: { text: "Pehli salary account mein aane do.", all: [[{ fact: "salaries", atLeast: 1 }]] },
    reward: 500,
    outro: "SMS aaya: 'Credited'. Is shabd se pyaara kuch nahi. Mummy ke liye saree pakki.",
  },
  {
    n: 4,
    title: "Dilli Darshan",
    where: "Poori NCR",
    scene: [
      { who: "Sameer", text: "Bhai Noida-office-PG, bas? Dilli dekhi hai? Chandni Chowk ke parathe khaaye hain?" },
      { who: "Ramesh Bhaiya", text: "Ghoomo beta. Dilli dil se dekhi jaati hai, Maaps se nahi." },
    ],
    goal: {
      text: "8 jagah ghoomo aur Dilli ka Khana list se 2 dish khao.",
      all: [[{ fact: "placesVisited", atLeast: 8 }], [{ fact: "dishesEaten", atLeast: 2 }]],
    },
    reward: 400,
    outro: "Pair dukh rahe hain, pet bhara hai. Ab tum sach mein Dilli wale ho.",
  },
  {
    n: 5,
    title: "Appraisal ka Mausam",
    where: "Office, meeting room 3",
    scene: [
      { who: "Manager", text: "Self-review mein apne baare mein likho. Lekin humble rehna. Lekin confident bhi." },
      { who: "Ritika", text: "Sab 'exceeds expectations' likhte hain. Phir 'meets' milta hai. Circle of life." },
    ],
    goal: {
      text: "Pehla appraisal dekho (ya 40 din kaam karke dikhao).",
      all: [
        [
          { fact: "appraisals", atLeast: 1 },
          { fact: "daysWorked", atLeast: 40 },
        ],
      ],
    },
    reward: 600,
    outro: "Hike: 'competitive'. Matlab? Koi nahi jaanta. Party phir bhi di.",
  },
  {
    n: 6,
    title: "Naukri Badlo",
    where: "LinkedOut DMs",
    scene: [
      { who: "Recruiter", text: "Hi! Exciting opportunity, Gurugram, 'fast-paced'. Notice period kitna hai?" },
      { who: "Sameer", text: "Switch kar le. Loyalty ka hike 7%, switch ka 40%. Maths hai bhai." },
    ],
    goal: {
      text: "Naukri switch karo (ya 90 din tak tike raho, woh bhi kamaal hai).",
      all: [
        [
          { fact: "jobSwitches", atLeast: 1 },
          { fact: "daysWorked", atLeast: 90 },
        ],
      ],
    },
    reward: 800,
    outro: "Farewell mein samosa aur 'stay in touch'. Kabhi touch nahi hoga. Theek hai.",
  },
  {
    n: 7,
    title: "Ghar Badlo",
    where: "Ghar ki talaash",
    scene: [
      { who: "Bunty", text: "Tu PG chhod raha hai? Bhai mera charger toh de ja. Mera wala. Jo tere paas hai." },
      { who: "Broker", text: "Sir, 1BHK, metro se 'walking distance'. Bas 25 minute. Brokerage ek mahina." },
    ],
    goal: {
      text: "Naya ghar lo (ya ₹75,000 jodo, deposit ke liye).",
      all: [
        [
          { fact: "houseMoves", atLeast: 1 },
          { fact: "bankBalance", atLeast: 75000 },
        ],
      ],
    },
    reward: 1000,
    outro: "Apna ghar. Apna geyser. Koi timer nahi. Bunty phir bhi har Sunday aata hai.",
  },
  {
    n: 8,
    title: "Cyber City ka Team Lead",
    where: "Cyber City, Gurugram",
    scene: [
      { who: "Director", text: "We're making you team lead. Same salary for now, more 'ownership'." },
      { who: "Ritika", text: "Ownership matlab saari galtiyan tumhari. Congratulations!" },
      { who: "Ramesh Bhaiya", text: "Bada aadmi ban gaya mera chai wala customer. Aaj chai free." },
    ],
    goal: {
      text: "Cyber City pahuncho aur team lead bano (promotion, ya 150 din kaam).",
      all: [
        [{ fact: "cyberCityVisits", atLeast: 1 }],
        [
          { fact: "promotions", atLeast: 1 },
          { fact: "daysWorked", atLeast: 150 },
        ],
      ],
    },
    reward: 2000,
    outro: "Sector 62 ke PG se Cyber City ki team tak. Dilli ne thakaya bhi, banaya bhi. Kahaani jaari hai.",
  },
];

export function chapterByNumber(n: number): Chapter | undefined {
  return CHAPTERS.find((c) => c.n === n);
}

/** Any fact a provider did not give reads as 0. */
export function factOf(facts: Partial<StoryFacts>, fact: StoryFact): number {
  return facts[fact] ?? 0;
}

export function goalMet(goal: Goal, facts: Partial<StoryFacts>): boolean {
  return goal.all.every((group) => group.some((g) => factOf(facts, g.fact) >= g.atLeast));
}

/** Per group, how far along: the closest gate in it, as `have`/`need`. */
export function goalProgress(goal: Goal, facts: Partial<StoryFacts>): { have: number; need: number }[] {
  return goal.all.map((group) => {
    const best = [...group].sort((a, b) => factOf(facts, b.fact) / b.atLeast - factOf(facts, a.fact) / a.atLeast)[0];
    if (!best) return { have: 0, need: 0 };
    return { have: Math.min(factOf(facts, best.fact), best.atLeast), need: best.atLeast };
  });
}

/** The chapter to play now: the first not done, or null when the story is finished. */
export function currentChapter(done: ReadonlySet<number>): Chapter | null {
  return CHAPTERS.find((c) => !done.has(c.n)) ?? null;
}

/** The claim id a finished chapter is stored under. */
export function chapterClaimId(n: number): string {
  return `story:${n}`;
}
