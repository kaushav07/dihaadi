import { isWaterShort } from "../economy/bills";
import type { Act, Animal, Objective, Quest } from "../schema/quests";
import { NPC_SPRITES } from "../world/tiles";
import { quests } from "./quests";

/** A street's place, as the game scenes name it. */
export type QuestPlace = { kind: "area" | "hub" | "station"; id: string };

/** Someone standing in a street or Zone who has a side quest for the Player. */
export type QuestGiver = {
  questId: string;
  name: string;
  /** Index into the NPC sheets (`NPC_SPRITES`). */
  sprite: number;
};

/** One string per place: `area:<id>`, `hub:<id>` or `station:<id>`. */
export function questPlaceKey(place: QuestPlace): string {
  return `${place.kind}:${place.id}`;
}

/** Whether `hour` (0 to 24, fractions allowed) falls in the quest's window; `from > to` wraps midnight. */
export function inWindow(hours: { from: number; to: number }, hour: number): boolean {
  const h = ((hour % 24) + 24) % 24;
  return hours.from < hours.to ? h >= hours.from && h < hours.to : h >= hours.from || h < hours.to;
}

/**
 * Whether a quest can be had while these festivals are on, in this game month (1-12; null if not
 * known): everyday quests always, festival ones on their days, water ones while water is short
 * (the same months the Ghar app offers a tanker).
 */
export function inSeason(
  quest: Pick<Quest, "festival" | "waterShort">,
  festivals: readonly string[],
  month: number | null = null,
): boolean {
  if (quest.waterShort && (month === null || !isWaterShort(month))) return false;
  return quest.festival === undefined || festivals.includes(quest.festival);
}

/**
 * Whether a Player living in `homeAreaId` can ever meet this quest's giver: an Area's street is
 * only the street outside the Player's own Home, so Area quests are for the people who live there.
 */
export function reachableFrom(quest: Pick<Quest, "place">, homeAreaId: string): boolean {
  return !quest.place.startsWith("area:") || quest.place === `area:${homeAreaId}`;
}

/**
 * Quests whose giver stands at this place (and Zone, or null for the street) at this hour.
 * Festival quests only turn up while their festival (one of `festivals`) is on.
 */
export function questsAt(
  place: QuestPlace,
  zone: string | null,
  hour: number,
  festivals: readonly string[] = [],
  month: number | null = null,
): Quest[] {
  const key = questPlaceKey(place);
  return quests.filter(
    (q) => q.place === key && (q.zone ?? null) === zone && inWindow(q.hours, hour) && inSeason(q, festivals, month),
  );
}

/** The people in this street or Zone who offer a side quest right now. */
export function questGiversAt(
  place: QuestPlace,
  zone: string | null,
  hour: number,
  festivals: readonly string[] = [],
  month: number | null = null,
): QuestGiver[] {
  return questsAt(place, zone, hour, festivals, month).map((q) => ({
    questId: q.id,
    name: q.giver.name,
    sprite: NPC_SPRITES[q.giver.sprite],
  }));
}

/** The key of a game day, once per day a quest can be done: "2027-4-8". */
export function questDayKey(t: { year: number; month: number; day: number }): string {
  return `${t.year}-${t.month}-${t.day}`;
}

export type QuestStatus = "none" | "accepted" | "done";

/** What the Player sends to prove they did the objective. The Worker checks it against the data. */
export type QuestProof = { score?: number; count?: number; choice?: number };

export type ProofError = "score_too_low" | "not_enough" | "wrong_choice" | "wrong_place" | "bad_proof";

/**
 * Whether the Player has done what the quest asks. `herePlace` is the place key the Player is at
 * (the Worker's view: Home counts as `area:<their area>`). Returns null when it is done, or why not.
 */
export function checkProof(objective: Objective, proof: QuestProof, herePlace: string): ProofError | null {
  switch (objective.kind) {
    case "minigame":
      if (proof.score === undefined || !Number.isFinite(proof.score)) return "bad_proof";
      return proof.score >= objective.pass ? null : "score_too_low";
    case "visit":
      return herePlace === objective.place ? null : "wrong_place";
    case "act":
      if (proof.count === undefined || !Number.isFinite(proof.count)) return "bad_proof";
      return proof.count >= objective.count ? null : "not_enough";
    case "choice": {
      if (proof.choice === undefined || !Number.isInteger(proof.choice)) return "bad_proof";
      return objective.options[proof.choice]?.correct ? null : "wrong_choice";
    }
  }
}

/** Short instruction for what to do next, for the Kaam Chalu app. */
export function nextStep(quest: Quest): string {
  const o = quest.objective;
  switch (o.kind) {
    case "minigame":
      return `${quest.giver.name} ke paas wapas jao aur kaam shuru karo.`;
    case "visit":
      return o.todo;
    case "act":
      return o.todo;
    case "choice":
      return `${quest.giver.name} se baat karo.`;
  }
}

/** Whether this world action counts toward the quest's act objective. */
export function actCounts(objective: Objective, act: Act, animal: string): boolean {
  return objective.kind === "act" && objective.act === act && objective.animal === (animal as Animal);
}

/** Whether entering this place (and Zone) completes a visit objective. */
export function visitReached(objective: Objective, place: QuestPlace, zone: string | null): boolean {
  if (objective.kind !== "visit") return false;
  if (objective.place !== questPlaceKey(place)) return false;
  return objective.zone === undefined || objective.zone === zone;
}

/** "Shaam 5 se 9 baje" style window for hints. */
export function windowText(hours: { from: number; to: number }): string {
  const f = (h: number) => `${String(Math.floor(h) % 24).padStart(2, "0")}:00`;
  return `${f(hours.from)} se ${f(hours.to)}`;
}
