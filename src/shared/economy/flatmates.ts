import { seededRng } from "../world/random";
import { type HousingKind, isSharedFlat, type Lease, sharersOf } from "./housing";

/**
 * Flatmates in a shared 2BHK or 3BHK: one or two people with a personality each (the clean freak,
 * the late-night gamer, the one who never buys milk), a weekly chores rota (dishes, trash, the
 * water cans), and the small fridge-and-sink conflicts of the day. How each answer lands moves the
 * mood and the bond with that flatmate. Pure; the Worker saves the result in the economy document.
 */

export type Trait = "clean-freak" | "gamer" | "milk-skipper";
export const TRAITS: readonly Trait[] = ["clean-freak", "gamer", "milk-skipper"];

export const TRAIT_LABEL: Record<Trait, string> = {
  "clean-freak": "The clean freak",
  gamer: "The late-night gamer",
  "milk-skipper": "Never buys milk",
};

export type Flatmate = {
  id: string;
  name: string;
  trait: Trait;
  /** How it is between you, -10 (cold war) to +10 (best buddies). */
  bond: number;
};

export type Chore = "dishes" | "trash" | "water";
export const CHORES: readonly Chore[] = ["dishes", "trash", "water"];
export const CHORE_LABEL: Record<Chore, string> = {
  dishes: "Bartan (dishes)",
  trash: "Kooda bahar (trash)",
  water: "Paani ke can (water cans)",
};

export type FlatState = {
  /** The lease this household is for (`optionId@startMonth`): a new lease, new flatmates. */
  lease: string;
  mates: Flatmate[];
  /** The game week the rota is on (see {@link gameWeek}). */
  week: number;
  /** The Player's chores done this week. */
  done: Chore[];
  /** The game day (`y-m-d`) whose conflict was last answered. */
  answered: string | null;
};

export const BOND_MIN = -10;
export const BOND_MAX = 10;
const clampBond = (n: number) => Math.max(BOND_MIN, Math.min(BOND_MAX, n));

export function bondLabel(bond: number): string {
  if (bond >= 6) return "Best buddies";
  if (bond >= 2) return "Achhe dost";
  if (bond > -2) return "Theek-thaak";
  if (bond > -6) return "Thoda tension";
  return "Cold war";
}

const NAMES = ["Rohan", "Aakash", "Simran", "Neha", "Kabir", "Ishaan", "Tanvi", "Pranav", "Ayesha", "Varun", "Meghna"];

export const leaseKey = (lease: Pick<Lease, "optionId" | "startMonth">) => `${lease.optionId}@${lease.startMonth}`;

/** The game week of a game date: weeks start on Monday. */
export function gameWeek(d: { year: number; month: number; day: number }): number {
  const days = Math.floor(Date.UTC(d.year, d.month - 1, d.day) / 86_400_000);
  // 1 Jan 1970 was a Thursday: shift so weeks turn over on Monday.
  return Math.floor((days + 3) / 7);
}

/** The household for a new lease: as many flatmates as the flat has other rooms, seeded. */
export function newFlat(lease: Pick<Lease, "optionId" | "startMonth" | "kind">, playerId: string, week: number) {
  const rng = seededRng(`flat|${playerId}|${leaseKey(lease)}`);
  const names = rng.shuffle(NAMES);
  const traits = rng.shuffle(TRAITS);
  const mates: Flatmate[] = Array.from({ length: sharersOf(lease.kind) - 1 }, (_, i) => ({
    id: `m${i + 1}`,
    name: names[i] as string,
    trait: traits[i] as Trait,
    bond: 0,
  }));
  return { lease: leaseKey(lease), mates, week, done: [], answered: null } satisfies FlatState;
}

/** Who does which chore in a week: the jobs turn round the household, one step a week. */
export function rota(flat: Pick<FlatState, "mates">, week: number): Record<Chore, "you" | string> {
  const members = ["you", ...flat.mates.map((m) => m.id)];
  const out = {} as Record<Chore, string>;
  CHORES.forEach((c, i) => {
    out[c] = members[(i + week) % members.length] as string;
  });
  return out;
}

/** The Player's chores in a week. */
export function myChores(flat: Pick<FlatState, "mates">, week: number): Chore[] {
  const r = rota(flat, week);
  return CHORES.filter((c) => r[c] === "you");
}

/** How reliably each kind of flatmate does their own chores. */
const RELIABLE: Record<Trait, number> = { "clean-freak": 0.95, gamer: 0.55, "milk-skipper": 0.75 };

/** A water-can run: two 20 L cans, which the flatmates pay back their share of. */
export const WATER_RUN = 80;

export type FlatChange = { flat: FlatState; mood: number; notes: string[] };

const shift = (mates: Flatmate[], by: (m: Flatmate) => number) =>
  mates.map((m) => ({ ...m, bond: clampBond(m.bond + by(m)) }));

/**
 * Doing one of your chores this week: a little lift and goodwill all round (the clean freak
 * loves clean dishes). Null if it is not yours this week or already done.
 */
export function doChore(flat: FlatState, chore: Chore, week: number): FlatChange | null {
  if (flat.week !== week || !myChores(flat, week).includes(chore) || flat.done.includes(chore)) return null;
  const mates = shift(flat.mates, (m) => (m.trait === "clean-freak" && chore === "dishes" ? 2 : 1));
  return { flat: { ...flat, mates, done: [...flat.done, chore] }, mood: 2, notes: [] };
}

/** The water run's money: you pay the shop, each flatmate pays you back their share on UPI. */
export function waterRunMoves(flat: Pick<FlatState, "mates">): { amount: number; note: string }[] {
  const share = Math.round(WATER_RUN / (flat.mates.length + 1));
  return [
    { amount: -WATER_RUN, note: "Paani ke 2 can (flat)" },
    ...flat.mates.map((m) => ({ amount: share, note: `UPI from ${m.name}: water can share` })),
  ];
}

/** At most this many past weeks are settled at once (a Player back after a long break). */
const MAX_WEEKS = 8;

/**
 * Settles every week that has ended since `flat.week`: your chores skipped cost goodwill and a
 * little mood, flatmates who skipped theirs cost you some mood, and a flatmate you get on well
 * with (or badly) shows it. Ends on `week` with nothing done yet.
 */
export function settleWeeks(flat: FlatState, week: number, playerId: string): FlatChange {
  if (week <= flat.week) return { flat, mood: 0, notes: [] };
  let mates = flat.mates;
  let mood = 0;
  const notes: string[] = [];
  const first = Math.max(flat.week, week - MAX_WEEKS);
  for (let w = first; w < week; w++) {
    const r = rota({ mates }, w);
    const done = w === flat.week ? flat.done : [];
    const skipped = myChores({ mates }, w).filter((c) => !done.includes(c));
    if (skipped.length > 0) {
      mates = shift(mates, (m) => -(m.trait === "clean-freak" ? 2 : 1) * skipped.length);
      mood -= 2 * skipped.length;
      const who = mates[0]?.name ?? "Flatmate";
      notes.push(
        `Rota pe tumhara naam tha (${skipped.map((c) => CHORE_LABEL[c]).join(", ")}). ${who} ne group pe photo daal di.`,
      );
    }
    for (const m of mates) {
      const theirs = CHORES.filter((c) => r[c] === m.id);
      const rng = seededRng(`flat-chores|${playerId}|${flat.lease}|${w}|${m.id}`);
      const missed = theirs.filter(() => !rng.chance(RELIABLE[m.trait]));
      if (missed.length > 0) {
        mood -= missed.length;
        notes.push(`${m.name} ne ${missed.map((c) => CHORE_LABEL[c]).join(", ")} skip kiya. Sink mein Everest.`);
      }
    }
    for (const m of mates) {
      if (m.bond >= 6) {
        mood += 2;
        notes.push(`${m.name} ne Sunday ko sabke liye chai aur pakode banaye.`);
      } else if (m.bond <= -6) {
        mood -= 2;
        notes.push(`${m.name} se cold war chal rahi hai. Fridge mein alag shelf, alag doodh.`);
      }
    }
  }
  return { flat: { ...flat, mates, week, done: [] }, mood, notes };
}

export type ConflictChoice = {
  id: string;
  label: string;
  /** Mood change for the Player. */
  mood: number;
  /** Bond change with the flatmate in it. */
  bond: number;
  /** Rupees it costs (milk, a pizza). */
  cost: number;
  reply: string;
};

export type ConflictKind = {
  id: string;
  trait: Trait | "any";
  text: string;
  choices: ConflictChoice[];
};

/** The day's small household moments, by who is in them. `{name}` is the flatmate. */
export const CONFLICTS: readonly ConflictKind[] = [
  {
    id: "milk",
    trait: "milk-skipper",
    text: "Fridge khola: doodh ki thaili khaali, wapas fridge mein rakhi hui. {name} ne phir naya nahi laaya.",
    choices: [
      {
        id: "buy",
        label: "Khud le aao (Mother Dairy, ₹28)",
        mood: 0,
        bond: 1,
        cost: 28,
        reply: "{name}: 'Arre thanks yaar, kal pakka main.'",
      },
      {
        id: "note",
        label: "Fridge pe note: 'DOODH = SHARED'",
        mood: 1,
        bond: -1,
        cost: 0,
        reply: "{name} ne note ke neeche likha: 'ok 🙏'.",
      },
      {
        id: "black",
        label: "Kaali chai pi lo",
        mood: -2,
        bond: 0,
        cost: 0,
        reply: "Kaali chai. Healthy hai, sab kehte hain.",
      },
    ],
  },
  {
    id: "headshots",
    trait: "gamer",
    text: "Raat ke 2 baje {name} ki awaaz deewar ke paar: 'PUSH B! PUSH B! Revive kar!'",
    choices: [
      {
        id: "join",
        label: "Ek match saath khel lo",
        mood: 3,
        bond: 2,
        cost: 0,
        reply: "Chicken dinner! Neend gayi, par dosti pakki.",
      },
      {
        id: "ask",
        label: "Politely bolo: 'Kal office hai bhai'",
        mood: 0,
        bond: 0,
        cost: 0,
        reply: "{name}: 'Sorry sorry, headphone wala mic lagata hoon.'",
      },
      {
        id: "bang",
        label: "Deewar pe dhad-dhad",
        mood: -1,
        bond: -2,
        cost: 0,
        reply: "Khamoshi. Subah {name} ne 'good morning' nahi bola.",
      },
    ],
  },
  {
    id: "sink",
    trait: "clean-freak",
    text: "{name}: 'Sink mein ye kiske bartan hain?' (Tumhare. Kal raat ke maggi wale.)",
    choices: [
      {
        id: "wash",
        label: "Abhi dho deta/deti hoon",
        mood: -1,
        bond: 2,
        cost: 0,
        reply: "{name} ne sink ki photo khinchi. Is baar achhe wali.",
      },
      {
        id: "later",
        label: "'Raat ko pakka dhoyenge'",
        mood: 0,
        bond: -1,
        cost: 0,
        reply: "{name} ne calendar reminder laga diya. Tumhare liye.",
      },
      {
        id: "didi",
        label: "'Kal didi aayegi na'",
        mood: 1,
        bond: -2,
        cost: 0,
        reply: "{name}: 'Didi Sunday ko nahi aati.' Silence.",
      },
    ],
  },
  {
    id: "leftovers",
    trait: "any",
    text: "Tumhara kal ka bacha rajma fridge se gayab. {name}: 'Mujhe laga sabka hai.'",
    choices: [
      {
        id: "share",
        label: "Koi baat nahi, share karo",
        mood: -1,
        bond: 2,
        cost: 0,
        reply: "{name}: 'Bhai tu best hai. Kal ka khaana mera.'",
      },
      {
        id: "label",
        label: "Agli baar dabbe pe naam likhoge",
        mood: 0,
        bond: 0,
        cost: 0,
        reply: "Marker se: 'MERA'. Dabba ab safe hai.",
      },
      {
        id: "pizza",
        label: "Hisaab barabar: aaj {name} pizza mangwayega",
        mood: 2,
        bond: -1,
        cost: 0,
        reply: "Pizza aaya. {name} ne aankhein ghuma ke paise diye.",
      },
    ],
  },
  {
    id: "wifi",
    trait: "any",
    text: "WiFi ka bill: {name} ne PhonePaisa pe 'split ₹699' ki request bheji. Router uske room mein hai.",
    choices: [
      {
        id: "pay",
        label: "Turant pay karo (₹350)",
        mood: 0,
        bond: 1,
        cost: 350,
        reply: "{name}: '✅ received. Tum hi ho ek responsible.'",
      },
      {
        id: "router",
        label: "Pay karo, par router hall mein rakhwao (₹350)",
        mood: 1,
        bond: 0,
        cost: 350,
        reply: "Router hall mein. Signal: 4 bars. Peace.",
      },
    ],
  },
  {
    id: "parathe",
    trait: "any",
    text: "{name} ne ghar se aaye aloo ke paranthe garam kiye, sabke liye. Achaar bhi hai.",
    choices: [
      {
        id: "chai",
        label: "'Thank you! Chai main banata/banati hoon'",
        mood: 3,
        bond: 2,
        cost: 0,
        reply: "Balcony pe paranthe, chai aur gossip. Flat wali life.",
      },
    ],
  },
];

/** How often a day brings a moment. */
export const CONFLICT_CHANCE = 0.45;

export type TodayConflict = { kind: ConflictKind; mate: Flatmate; text: string; choices: ConflictChoice[] };

const fill = (s: string, name: string) => s.replaceAll("{name}", name);

/** The day's moment in the flat, if any, seeded by the household and the game day. */
export function conflictOn(flat: FlatState, playerId: string, dayKey: string): TodayConflict | null {
  if (flat.mates.length === 0) return null;
  const rng = seededRng(`flat-moment|${playerId}|${flat.lease}|${dayKey}`);
  if (!rng.chance(CONFLICT_CHANCE)) return null;
  const mate = rng.pick(flat.mates);
  const pool = CONFLICTS.filter((c) => c.trait === "any" || c.trait === mate.trait);
  const kind = rng.pick(pool);
  return {
    kind,
    mate,
    text: fill(kind.text, mate.name),
    choices: kind.choices.map((c) => ({ ...c, label: fill(c.label, mate.name), reply: fill(c.reply, mate.name) })),
  };
}

/** Answering the day's moment: null when there is none today, it is answered, or no such choice. */
export function answerConflict(
  flat: FlatState,
  playerId: string,
  dayKey: string,
  choiceId: string,
): (FlatChange & { cost: number; reply: string; mate: Flatmate }) | null {
  if (flat.answered === dayKey) return null;
  const today = conflictOn(flat, playerId, dayKey);
  const choice = today?.choices.find((c) => c.id === choiceId);
  if (!today || !choice) return null;
  const mates = flat.mates.map((m) => (m.id === today.mate.id ? { ...m, bond: clampBond(m.bond + choice.bond) } : m));
  return {
    flat: { ...flat, mates, answered: dayKey },
    mood: choice.mood,
    notes: [],
    cost: choice.cost,
    reply: choice.reply,
    mate: today.mate,
  };
}

/**
 * The household for where the Player lives now: kept for the same lease, made new for a new
 * shared flat (a new lease), none for a PG, a 1RK or the basic room.
 */
export function flatFor(
  flat: FlatState | null,
  lease: (Pick<Lease, "optionId" | "startMonth"> & { kind: HousingKind }) | null,
  playerId: string,
  week: number,
): FlatState | null {
  if (!lease || !isSharedFlat(lease.kind)) return null;
  if (flat && flat.lease === leaseKey(lease)) return flat;
  return newFlat(lease, playerId, week);
}
