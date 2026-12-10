import { type Company, companySchema } from "./schema/companies";

const companyFiles = import.meta.glob<unknown>("../../data/companies/*.json", { eager: true, import: "default" });

/** Every Company in `data/companies/`, validated against the schema, in id order. */
export const companies: Company[] = Object.values(companyFiles)
  .map((f) => companySchema.parse(f))
  .sort((a, b) => a.id.localeCompare(b.id));
