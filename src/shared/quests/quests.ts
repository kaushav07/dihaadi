import { type Quest, questsFileSchema } from "../schema/quests";

const files = import.meta.glob<unknown>("../../../data/quests/*.json", { eager: true, import: "default" });

/** Every side quest, from every file in `data/quests/`, validated. Throws at load if the data is invalid. */
export const quests: Quest[] = Object.keys(files)
  .sort()
  .flatMap((path) => questsFileSchema.parse(files[path]));

const byId = new Map(quests.map((q) => [q.id, q]));

export function questById(id: string): Quest | undefined {
  return byId.get(id);
}
