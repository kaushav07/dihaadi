import { type Role, roleSchema } from "./schema/roles";

const roleFiles = import.meta.glob<unknown>("../../data/roles/*.json", { eager: true, import: "default" });

/** Every Role in `data/roles/`, validated against the schema, in id order. */
export const roles: Role[] = Object.values(roleFiles)
  .map((f) => roleSchema.parse(f))
  .sort((a, b) => a.id.localeCompare(b.id));
