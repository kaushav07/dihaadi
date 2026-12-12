/**
 * Which kind of building an office tower is, from its hub (and Company): a Gurugram glass tower,
 * a Noida IT-park block, a Connaught Place heritage floor or an Okhla startup loft. The theme sets
 * the floor, the pantry, the extras (standing desks, a balcony, ping-pong) and, for the IT park,
 * heritage floor and startup loft, the work floor itself. Pure and deterministic: the same hub and
 * Company always get the same building.
 */
export type OfficeTheme = "glass" | "itpark" | "heritage" | "startup";

export const OFFICE_THEMES: readonly OfficeTheme[] = ["glass", "itpark", "heritage", "startup"];

/** Hubs with a known character. Everything else goes by its city. */
const HUB_THEMES: Readonly<Record<string, OfficeTheme>> = {
  // The two the game is built round: Cyber City's glass and Sector 62's IT parks.
  "cyber-city": "glass",
  "udyog-vihar": "glass",
  "noida-sector-62": "itpark",
  // Old Delhi blocks: the colonnade, ITO's government-era towers, Rajendra Place's 70s offices.
  "connaught-place": "heritage",
  "chandni-chowk": "heritage",
  ito: "heritage",
  "rajendra-place": "heritage",
  "bhikaji-cama-place": "heritage",
  // Industrial estates turned startup lofts.
  "okhla-industrial-area": "startup",
  "mohan-cooperative-industrial-estate": "startup",
  "naraina-industrial-area": "startup",
  "jasola-district-centre": "startup",
  "nehru-place": "startup",
  "noida-sector-18": "startup",
  // Glass towers on the Delhi side too.
  aerocity: "glass",
  "saket-district-centre": "glass",
  "netaji-subhash-place": "glass",
};

/** Cities by their usual office: Gurugram builds glass, Noida and the industrial towns IT parks. */
const CITY_THEMES: Readonly<Record<string, OfficeTheme>> = {
  gurugram: "glass",
  noida: "itpark",
  "greater-noida": "itpark",
  ghaziabad: "itpark",
  faridabad: "itpark",
  meerut: "itpark",
  delhi: "glass",
};

/** Companies whose own floor is a startup's wherever it is (bean bags travel with the culture). */
const STARTUP_COMPANIES: ReadonlySet<string> = new Set(["zomatoe"]);

/**
 * The building for an office tower. `hubId` is the street's hub, `cityId` the hub's city (used for
 * hubs without a known character), `companyId` the tenant when it is one of the Companies.
 */
export function officeTheme(spec: { hubId?: string; cityId?: string; companyId?: string }): OfficeTheme {
  if (spec.companyId && STARTUP_COMPANIES.has(spec.companyId)) return "startup";
  const byHub = spec.hubId ? HUB_THEMES[spec.hubId] : undefined;
  if (byHub) return byHub;
  const byCity = spec.cityId ? CITY_THEMES[spec.cityId] : undefined;
  return byCity ?? "glass";
}

/** What people call each kind of building, for signs and notes. */
export const THEME_NAMES: Readonly<Record<OfficeTheme, string>> = {
  glass: "Glass tower",
  itpark: "IT park",
  heritage: "Heritage office",
  startup: "Startup loft",
};
