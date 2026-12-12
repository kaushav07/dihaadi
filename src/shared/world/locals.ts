import { districtOf } from "./district";
import type { StreetPlace } from "./neighbourhood";
import { NPC_SPRITES } from "./tiles";

/**
 * Locals: the people who make one part of Delhi feel like itself. Cycle-rickshaw wallahs and
 * palledars in Chandni Chowk, aspirants with their notes in Mukherjee Nagar, gym bros and
 * Punjabi aunties in West Delhi, techies with lanyards in Cyber City, DU students in North
 * Campus, office folk on a chai break near every office. Written with affection: everyone is
 * someone you would be glad to meet. Pure: no Phaser, no DOM.
 */
export type LocalKind =
  | "rickshaw-wallah"
  | "porter"
  | "aspirant"
  | "coaching-tout"
  | "gym-bro"
  | "punjabi-aunty"
  | "techie"
  | "du-student"
  | "chai-break";

/** Each local's sprite sheet in npcs.png; their lines are `local.<kind>` in data/world/npc-lines.json. */
export const LOCAL_SPRITES: Readonly<Record<LocalKind, number>> = {
  "rickshaw-wallah": NPC_SPRITES.rickshawWallah,
  porter: NPC_SPRITES.porter,
  aspirant: NPC_SPRITES.aspirant,
  "coaching-tout": NPC_SPRITES.coachingTout,
  "gym-bro": NPC_SPRITES.gymBro,
  "punjabi-aunty": NPC_SPRITES.punjabiAunty,
  techie: NPC_SPRITES.techie,
  "du-student": NPC_SPRITES.duStudent,
  "chai-break": NPC_SPRITES.chaiBreak,
};

export const LOCAL_KINDS = Object.keys(LOCAL_SPRITES) as LocalKind[];

/** A local's line set id. */
export function localLineSet(kind: LocalKind): string {
  return `local.${kind}`;
}

/** Places known for their people, by Area, hub or station id. */
const BY_PLACE: Readonly<Record<string, readonly LocalKind[]>> = {
  // Old Delhi's lanes.
  "chandni-chowk": ["rickshaw-wallah", "porter"],
  "chawri-bazaar": ["rickshaw-wallah", "porter"],
  "jama-masjid": ["rickshaw-wallah", "porter"],
  "lal-quila": ["rickshaw-wallah"],
  "delhi-gate": ["rickshaw-wallah"],
  // The UPSC belt.
  "mukherjee-nagar": ["aspirant", "coaching-tout"],
  "gtb-nagar": ["aspirant", "coaching-tout", "du-student"],
  "rajendra-place": ["aspirant", "coaching-tout"],
  "rajendra-nagar": ["aspirant", "coaching-tout"],
  "karol-bagh": ["aspirant"],
  // North Campus.
  "vishwa-vidyalaya": ["du-student"],
  "kamla-nagar": ["du-student"],
  "vidhan-sabha": ["du-student"],
  // West Delhi.
  "rajouri-garden": ["gym-bro", "punjabi-aunty"],
  "punjabi-bagh": ["gym-bro", "punjabi-aunty"],
  "punjabi-bagh-west": ["gym-bro", "punjabi-aunty"],
  "tilak-nagar": ["punjabi-aunty", "gym-bro"],
  "subhash-nagar": ["punjabi-aunty"],
  "tagore-garden": ["punjabi-aunty"],
  "ramesh-nagar": ["punjabi-aunty"],
  "kirti-nagar": ["gym-bro"],
  "janakpuri": ["punjabi-aunty", "gym-bro"],
  "janakpuri-east": ["punjabi-aunty"],
  "janakpuri-west": ["punjabi-aunty"],
  "paschim-vihar": ["gym-bro", "punjabi-aunty"],
  "patel-nagar": ["punjabi-aunty", "aspirant"],
  // Tech parks.
  "cyber-city": ["techie", "chai-break"],
  "udyog-vihar": ["techie", "chai-break"],
  "golf-course-road": ["techie"],
  "sohna-road": ["techie"],
  "noida-sector-62": ["techie", "chai-break"],
  "noida-sector-63": ["techie", "chai-break"],
  "noida-sector-125": ["techie", "chai-break"],
  "noida-sector-132": ["techie"],
  "noida-sector-142": ["techie"],
  "noida-special-economic-zone": ["techie"],
  "knowledge-park": ["du-student", "techie"],
};

/** Districts whose offices are full of techies. */
const TECH_DISTRICTS = new Set(["gurugram", "noida", "greater-noida"]);

/**
 * The locals who walk a street, most typical first: the place's own people, then, near any
 * office, folk on a chai break (and techies in the tech districts), then Old Delhi's rickshaws
 * anywhere in the walled city. Empty for a street with no locals of its own.
 */
export function localsFor(place: StreetPlace): LocalKind[] {
  const out = new Set<LocalKind>(BY_PLACE[place.id] ?? []);
  const district = districtOf(place);
  if (place.kind === "hub") {
    if (TECH_DISTRICTS.has(district)) out.add("techie");
    out.add("chai-break");
  }
  if (district === "old-delhi" && place.kind !== "hub") out.add("rickshaw-wallah");
  return [...out];
}

/** How many locals a street gets, by how many kinds it has: a few, never a crowd of one type. */
export function localCount(kinds: number, roll: number): number {
  if (kinds === 0) return 0;
  return Math.min(5, 2 + kinds + (roll < 0.5 ? 0 : 1));
}
