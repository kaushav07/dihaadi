import approachData from "../../../data/work/approaches.json";
import { type Approach, approachSchema } from "../schema/work";

/** The ways to tackle a Work Item, from `data/work/approaches.json`. */
export const approaches: Approach[] = approachSchema.array().parse(approachData);
