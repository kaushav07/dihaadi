import { type Skill, skillSchema } from "./schema/skills";

const skillFiles = import.meta.glob<unknown>("../../data/skills/*.json", { eager: true, import: "default" });

/** Every Skill in `data/skills/`, validated against the schema. */
export const skills: Skill[] = Object.values(skillFiles).map((f) => skillSchema.parse(f));
