import civilServicesData from "../../data/government/civil-services.json";
import { type Company, companySchema } from "./schema/companies";

const companyFiles = import.meta.glob<unknown>("../../data/companies/*.json", { eager: true, import: "default" });

/** Every Company in `data/companies/`, validated against the schema, in id order: the ones that hire. */
export const companies: Company[] = Object.values(companyFiles)
  .map((f) => companySchema.parse(f))
  .sort((a, b) => a.id.localeCompare(b.id));

/**
 * The government, for Players who clear the UPSC: a Job can be held there like at any Company,
 * but it never posts openings, so it stays out of `companies`.
 */
export const civilService: Company = companySchema.parse(civilServicesData);

/** Everyone a Job can be at: the Companies and the government. */
export const employers: Company[] = [...companies, civilService];

/** The employer a Job names, Company or government. */
export function employerById(id: string): Company | undefined {
  return employers.find((c) => c.id === id);
}
