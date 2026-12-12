import data from "../../../data/world/npc-lines.json";
import { type NpcCharacter, npcLinesSchema } from "../schema/world";

/** Every street character's lines, validated. Throws at load if the data is invalid. */
export const npcLines = npcLinesSchema.parse(data);

/** A character by line set id, "<theme>.<character>", for example "office.hr". */
export function npcCharacter(lineSetId: string): NpcCharacter | undefined {
  const [theme, id] = lineSetId.split(".");
  if (
    theme !== "residential" &&
    theme !== "office" &&
    theme !== "station" &&
    theme !== "venue" &&
    theme !== "zone" &&
    theme !== "local"
  )
    return undefined;
  return id ? npcLines[theme][id] : undefined;
}
