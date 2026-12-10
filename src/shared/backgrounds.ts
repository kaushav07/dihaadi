import collegeTierData from "../../data/backgrounds/college-tiers.json";
import degreeData from "../../data/backgrounds/degrees.json";
import { type CollegeTier, collegeTierSchema, type Degree, degreeSchema } from "./schema/backgrounds";

/** Every degree and college tier in `data/backgrounds/`, validated against the schema. */
export const degrees: Degree[] = degreeSchema.array().parse(degreeData);
export const collegeTiers: CollegeTier[] = collegeTierSchema.array().parse(collegeTierData);
