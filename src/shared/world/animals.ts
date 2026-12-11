import { keepOutTiles } from "./crowd";
import { type GridTile, reachableFrom, type StreetNpc, type StreetPlace, type WalkMap } from "./neighbourhood";
import { type Rng, seededRng } from "./random";
import { NPC_SPRITES, T } from "./tiles";

/**
 * Delhi's other residents: cows sitting in the road, street dogs asleep on the footpath (or
 * tagging along behind you), cats, pigeons at India Gate, monkeys round Raisina Hill, and
 * uncles walking their Labradors. Pure and seeded: same place, same animals.
 */

/** The animals the Player can pet, feed, shoo or photograph. */
export type Animal = "dog" | "cow" | "cat" | "pigeon" | "monkey";
/** What the Player can do with one. `photo` is an Instaglam moment. */
export type AnimalAct = "pet" | "feed" | "shoo" | "photo";

const BY_SPRITE: Partial<Record<number, Animal>> = {
  [NPC_SPRITES.dog]: "dog",
  [NPC_SPRITES.dogBlack]: "dog",
  [NPC_SPRITES.cow]: "cow",
  [NPC_SPRITES.cat]: "cat",
  [NPC_SPRITES.pigeon]: "pigeon",
  [NPC_SPRITES.monkey]: "monkey",
};
/** Wild animals in the Zones: in the way like any animal, but they only have their lines. */
const WILD = new Set<number>([NPC_SPRITES.peacock, NPC_SPRITES.nilgai, NPC_SPRITES.deer, NPC_SPRITES.duck]);

export function animalOf(npc: Pick<StreetNpc, "sprite">): Animal | null {
  return BY_SPRITE[npc.sprite] ?? null;
}

/** Any animal, tame or wild: they shuffle aside or let the Player by, and never swap places. */
export function isCreature(npc: Pick<StreetNpc, "sprite">): boolean {
  return animalOf(npc) !== null || WILD.has(npc.sprite);
}

/** What each animal lets you do, in menu order. */
export const ACTS: Record<Animal, AnimalAct[]> = {
  dog: ["pet", "feed", "photo"],
  cow: ["pet", "feed", "shoo", "photo"],
  cat: ["pet", "feed", "photo"],
  pigeon: ["feed", "shoo", "photo"],
  monkey: ["feed", "shoo", "photo"],
};

/** Menu labels, with what you give them. */
export const ACT_LABELS: Record<Animal, Partial<Record<AnimalAct, string>>> = {
  dog: { pet: "Pet Sheru", feed: "Give a Parle-G", photo: "Photo for Instaglam" },
  cow: { pet: "Pat Gauri", feed: "Give a roti", shoo: "Shoo, gently", photo: "Photo for Instaglam" },
  cat: { pet: "Pet the billi", feed: "Give some milk", photo: "Photo for Instaglam" },
  pigeon: { feed: "Throw some dana", shoo: "Shoo them", photo: "Photo for Instaglam" },
  monkey: { feed: "Give a banana (risky)", shoo: "Shoo (riskier)", photo: "Photo for Instaglam" },
};

/**
 * A menu label or line about this particular animal: the stock lines call every dog Sheru, so a
 * dog with another name (an uncle's Bruno) gets its own.
 */
export function namedFor(text: string, name: string | undefined): string {
  return name ? text.replace(/Sheru/g, name) : text;
}

/** What happens, in a line, by animal and act. `n` picks one of several. */
export function actLine(animal: Animal, act: AnimalAct, n: number): string {
  const lines = ACT_LINES[animal][act] ?? ["..."];
  return lines[Math.abs(Math.floor(n)) % lines.length] ?? "...";
}

const ACT_LINES: Record<Animal, Partial<Record<AnimalAct, string[]>>> = {
  dog: {
    pet: [
      "Sheru ne poonch itni hilaayi ki poora body hil gaya. Mood +2.",
      "Pet karte hi Sheru let gaya, pet dikhaya. Trust unlocked. Mood +2.",
    ],
    feed: [
      "Parle-G gaya, dosti aayi. Sheru ab aapke peeche peeche chalega.",
      "Ek biscuit maanga tha, poora packet chala gaya. Sheru: loyal for life.",
    ],
    photo: ["Instaglam: 'Gully ka asli boss 🐕' · 312 likes. Sheru ko credit nahi mila."],
  },
  cow: {
    pet: ["Gauri ne aankh band kar li. Peeche ek auto ruk gaya, aur kisi ne horn nahi bajaya. Mood +2."],
    feed: ["Roti gayi. Gauri ne aashirwaad diya (shayad). Mood +3."],
    shoo: [
      "Gauri dheere dheere uthi, ek baar aapko dekha, aur do kadam aage baith gayi. Progress.",
      "'Chalo Gauri, side mein.' Gauri ne socha, maana, aur road se hat gayi.",
    ],
    photo: ["Instaglam: 'Delhi traffic ka asli VIP 🐄' · 540 likes, 2 'Jai Gau Mata', 1 cab driver ka gussa."],
  },
  cat: {
    pet: ["Billi ne do second pet karne diya, phir yaad aaya ki wo billi hai. Mood +1."],
    feed: ["Doodh gaya. Billi ne thank you nahi bola. Billi hai."],
    photo: ["Instaglam: 'Mood: ye billi' 🐈 · 870 likes. Cats > humans, as always."],
  },
  pigeon: {
    feed: ["Dana gira, aur 40 kabootar aasmaan se utre. Kahan the ye sab? Mood +1."],
    shoo: ["Phad-phad-phad! Kabootar ud gaye. Ek ne aapke kandhe ko 'blessing' de di."],
    photo: ["Instaglam: slow-mo kabootar, background mein India Gate · 1.2k likes. Classic."],
  },
  monkey: {
    feed: [
      "Banana diya. Bandar ne banana liya, aur aapka chashma bhi. Wapas mil gaya, 'fees' dekar.",
      "Bandar ne banana liya, chhila, khaya, aur aapko judge kiya. Mood +1.",
    ],
    shoo: ["Aapne haath hilaaya. Bandar ne bhi haath hilaaya. Wo jeet gaya. Aap side ho gaye."],
    photo: ["Instaglam: 'Raisina Hill ke asli sansad' 🐒 · 990 likes, 'sarkar bana lo' comments."],
  },
};

/** How many of each animal a street has: [fewest, most]. */
export type AnimalCounts = {
  cows: [number, number];
  dogs: [number, number];
  cats: [number, number];
  pigeons: [number, number];
  monkeys: [number, number];
  /** People walking a pet dog. */
  walkers: [number, number];
};

const NONE: [number, number] = [0, 0];

/** Old Delhi's lanes round Jama Masjid and the Red Fort: pigeons everywhere. */
const PIGEON_PLACES = new Set(["chandni-chowk", "chawri-bazaar", "jama-masjid", "lal-quila", "delhi-gate"]);
/** Raisina Hill and the ridge: monkeys. */
const MONKEY_PLACES = new Set([
  "central-secretariat",
  "lok-kalyan-marg",
  "patel-chowk",
  "seva-teerth",
  "rajiv-chowk",
  "civil-lines",
  "vidhan-sabha",
  "dhaula-kuan",
  "durgabai-deshmukh-south-campus",
  "sir-m-vishweshwaraiah-moti-bagh",
  "vishwa-vidyalaya",
]);

/** The animals of a place's street, by kind of place. */
export function animalsFor(place: StreetPlace): AnimalCounts {
  const base: AnimalCounts =
    place.kind === "area"
      ? { cows: [1, 2], dogs: [2, 3], cats: [1, 2], pigeons: NONE, monkeys: NONE, walkers: [1, 1] }
      : place.kind === "hub"
        ? { cows: [0, 1], dogs: [1, 2], cats: [0, 1], pigeons: NONE, monkeys: NONE, walkers: [0, 1] }
        : { cows: [0, 1], dogs: [1, 3], cats: [0, 1], pigeons: NONE, monkeys: NONE, walkers: [0, 1] };
  if (PIGEON_PLACES.has(place.id)) base.pigeons = [5, 8];
  if (MONKEY_PLACES.has(place.id)) base.monkeys = [2, 3];
  return base;
}

/** The animals of a Zone: pigeons on India Gate's lawns, more by the big monuments. */
export function zoneAnimalsFor(zoneId: string): AnimalCounts | null {
  if (zoneId === "india-gate") return { ...ZERO, pigeons: [10, 14], dogs: [1, 2], walkers: [1, 2] };
  if (zoneId === "jama-masjid" || zoneId === "red-fort" || zoneId === "chandni-chowk-main")
    return { ...ZERO, pigeons: [6, 9], dogs: [1, 1] };
  if (zoneId === "rashtrapati-bhavan-amrit-udyan" || zoneId === "kartavya-path")
    return { ...ZERO, monkeys: [2, 4], pigeons: [4, 6] };
  if (zoneId === "central-ridge" || zoneId === "northern-ridge") return { ...ZERO, monkeys: [3, 5] };
  return null;
}

const ZERO: AnimalCounts = { cows: NONE, dogs: NONE, cats: NONE, pigeons: NONE, monkeys: NONE, walkers: NONE };

const ROAD = new Set<number>([T.road, T.roadDashH, T.roadDashV, T.zebra, T.pothole]);

/**
 * Adds animals to a walkable map, on open reachable tiles that are nobody's, never in a doorway
 * nor near the spawn, using their own random numbers (the rest of the map is unchanged).
 * Cows sit in the road; half the dogs sleep; pigeons flock; each dog walker's dog has `owner`
 * set to the walker's index in `npcs`.
 */
export function addAnimals<M extends WalkMap>(map: M, counts: AnimalCounts, seed: string): M {
  const rng = seededRng(`${seed}:animals`);
  const W = map.width;
  const k = (t: GridTile) => t.y * W + t.x;
  const reach = reachableFrom(map, map.spawn);
  const keepOut = keepOutTiles(map);
  const taken = new Set(map.npcs.map((n) => k(n.tile)));
  const npcs: StreetNpc[] = [...map.npcs];
  const free = (t: GridTile) =>
    t.x > 0 &&
    t.y > 0 &&
    t.x < W - 1 &&
    t.y < map.height - 1 &&
    reach.has(k(t)) &&
    !keepOut.has(k(t)) &&
    !taken.has(k(t)) &&
    Math.abs(t.x - map.spawn.x) + Math.abs(t.y - map.spawn.y) >= 3;
  const spot = (r: Rng, ok: (t: GridTile) => boolean = () => true): GridTile | null => {
    for (let tries = 0; tries < 300; tries++) {
      const t = { x: r.int(1, W - 2), y: r.int(1, map.height - 2) };
      if (free(t) && ok(t)) return t;
    }
    return null;
  };
  const put = (npc: StreetNpc): number => {
    taken.add(k(npc.tile));
    npcs.push(npc);
    return npcs.length - 1;
  };
  const count = ([lo, hi]: [number, number]) => (hi <= 0 ? 0 : rng.int(lo, hi));

  for (let n = count(counts.cows); n > 0; n--) {
    const t = spot(rng, (tt) => ROAD.has(map.ground[k(tt)] ?? -1)) ?? spot(rng);
    if (t) put({ tile: t, sprite: NPC_SPRITES.cow, lineSetId: "zone.cow", wander: false, pose: "sit" });
  }
  for (let n = count(counts.dogs); n > 0; n--) {
    const t = spot(rng);
    if (!t) continue;
    const asleep = rng.chance(0.5);
    put({
      tile: t,
      sprite: rng.chance(0.6) ? NPC_SPRITES.dog : NPC_SPRITES.dogBlack,
      lineSetId: "zone.dog",
      wander: !asleep,
      ...(asleep ? { pose: "sleep" as const } : {}),
    });
  }
  for (let n = count(counts.cats); n > 0; n--) {
    const t = spot(rng);
    if (t) put({ tile: t, sprite: NPC_SPRITES.cat, lineSetId: "zone.cat", wander: true });
  }
  for (let n = count(counts.monkeys); n > 0; n--) {
    const t = spot(rng);
    if (t) put({ tile: t, sprite: NPC_SPRITES.monkey, lineSetId: "zone.monkey", wander: true });
  }
  // A flock: round one open spot, a few tiles across.
  const flock = count(counts.pigeons);
  const centre = flock > 0 ? spot(rng) : null;
  if (centre)
    for (let n = 0, tries = 0; n < flock && tries < 200; tries++) {
      const t = { x: centre.x + rng.int(-3, 3), y: centre.y + rng.int(-2, 2) };
      if (!free(t)) continue;
      put({ tile: t, sprite: NPC_SPRITES.pigeon, lineSetId: "zone.pigeon", wander: true });
      n++;
    }
  // Someone walking their dog, the dog a step behind.
  for (let n = count(counts.walkers); n > 0; n--) {
    for (let tries = 0; tries < 50; tries++) {
      const t = spot(rng);
      if (!t) break;
      const beside = [
        { x: t.x - 1, y: t.y },
        { x: t.x + 1, y: t.y },
        { x: t.x, y: t.y + 1 },
        { x: t.x, y: t.y - 1 },
      ].find(free);
      if (!beside) continue;
      const owner = put({ tile: t, sprite: NPC_SPRITES.dogWalker, lineSetId: "zone.dog-walker", wander: true });
      put({
        tile: beside,
        sprite: rng.chance(0.5) ? NPC_SPRITES.dog : NPC_SPRITES.dogBlack,
        lineSetId: "zone.pet-dog",
        wander: true,
        owner,
      });
      break;
    }
  }
  return { ...map, npcs };
}
