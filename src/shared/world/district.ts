import { ncrMap } from "../map";
import type { StreetPlace } from "./neighbourhood";

/**
 * The part of the NCR a place is in. Each district has its own look and street layout, so a
 * walk round Chandni Chowk never looks like a walk round Cyber City. Pure: no Phaser, no DOM.
 */
export type District =
  | "old-delhi"
  | "lutyens"
  | "east-delhi"
  | "dwarka"
  | "south-delhi"
  | "gurugram"
  | "noida"
  | "greater-noida"
  | "ghaziabad"
  | "faridabad";

export const DISTRICTS: readonly District[] = [
  "old-delhi",
  "lutyens",
  "east-delhi",
  "dwarka",
  "south-delhi",
  "gurugram",
  "noida",
  "greater-noida",
  "ghaziabad",
  "faridabad",
];

/** Places named outright, by id, whatever kind of place they are. */
const BY_ID: Record<string, District> = {
  // Old Delhi: the walled city and round it.
  "chandni-chowk": "old-delhi",
  "chawri-bazaar": "old-delhi",
  "jama-masjid": "old-delhi",
  "lal-quila": "old-delhi",
  "delhi-gate": "old-delhi",
  "kashmere-gate": "old-delhi",
  "tis-hazari": "old-delhi",
  "pul-bangash": "old-delhi",
  "pratap-nagar": "old-delhi",
  "new-delhi": "old-delhi",
  "ramakrishna-ashram-marg": "old-delhi",
  "civil-lines": "old-delhi",
  "kamla-nagar": "old-delhi",
  // Lutyens' Delhi and Connaught Place.
  "connaught-place": "lutyens",
  "rajiv-chowk": "lutyens",
  "barakhambha-road": "lutyens",
  "mandi-house": "lutyens",
  "supreme-court": "lutyens",
  janpath: "lutyens",
  "patel-chowk": "lutyens",
  "central-secretariat": "lutyens",
  "seva-teerth": "lutyens",
  "lok-kalyan-marg": "lutyens",
  "jor-bagh": "lutyens",
  "khan-market": "lutyens",
  "shivaji-stadium": "lutyens",
  "jawaharlal-nehru-stadium": "lutyens",
  "dhaula-kuan": "lutyens",
  "sir-m-vishweshwaraiah-moti-bagh": "lutyens",
  // Lutyens' residential Areas: bungalow lanes, Lodhi Colony's flats, embassy row.
  "lodhi-colony": "lutyens",
  chanakyapuri: "lutyens",
  // East Delhi, and ITO across the river from it.
  ito: "east-delhi",
  "laxmi-nagar": "east-delhi",
  "nirman-vihar": "east-delhi",
  "preet-vihar": "east-delhi",
  "mayur-vihar-phase-1": "east-delhi",
  "mayur-vihar-phase-2": "east-delhi",
  patparganj: "east-delhi",
  "patparganj-industrial-area": "east-delhi",
  "krishna-nagar": "east-delhi",
  shahdara: "east-delhi",
  "dilshad-garden": "east-delhi",
  "anand-vihar": "east-delhi",
  "new-ashok-nagar": "east-delhi",
  // Dwarka's sectors.
  dwarka: "dwarka",
  najafgarh: "dwarka",
  "yashobhoomi-dwarka-sector-25": "dwarka",
  nangli: "dwarka",
  "dhansa-bus-stand": "dwarka",
  // Industrial estates read like Faridabad's.
  "okhla-industrial-area": "faridabad",
  "mohan-cooperative-industrial-estate": "faridabad",
  "naraina-industrial-area": "faridabad",
  "mundka-industrial-area": "faridabad",
  "sahibabad-industrial-area": "faridabad",
  // Ghaziabad's stations, which have no city of their own.
  kaushambi: "ghaziabad",
  vaishali: "ghaziabad",
  // Noida stations west of the rest.
  "noida-sector-15": "noida",
  "noida-sector-16": "noida",
  "noida-sector-18": "noida",
  "botanical-garden": "noida",
  "okhla-bird-sanctuary": "noida",
};

/** Cities outside Delhi, by the `cityId` of their Areas and hubs. */
const BY_CITY: Record<string, District> = {
  gurugram: "gurugram",
  noida: "noida",
  "greater-noida": "greater-noida",
  ghaziabad: "ghaziabad",
  // Meerut reads like Ghaziabad: old bazaars, e-rickshaws, sugar-belt traffic.
  meerut: "ghaziabad",
  faridabad: "faridabad",
};

/** A district by map coordinates (the map's own pixels), for stations, which have no city. */
export function districtAt(x: number, y: number): District {
  if (x >= 870 && y >= 495) return "greater-noida";
  if (x >= 640 && y >= 270) return "noida";
  if (x >= 632 && y < 262) return "ghaziabad";
  if (y >= 520 && x >= 590) return "faridabad";
  if (x <= 335 && y >= 470) return "gurugram";
  if (x <= 270 && y >= 292 && y <= 420) return "dwarka";
  if (x >= 460 && x <= 520 && y >= 195 && y <= 265) return "old-delhi";
  if (x >= 465 && x <= 525 && y > 265 && y <= 350) return "lutyens";
  if (x >= 528 && y >= 150 && y <= 335) return "east-delhi";
  return "south-delhi";
}

const coords = new Map<string, { x: number; y: number }>(ncrMap.stations.map((s) => [s.id, { x: s.x, y: s.y }]));

/** Which district a street is in: by id, then by city, then by where it is on the map. */
export function districtOf(place: StreetPlace): District {
  const named = BY_ID[place.id];
  if (named) return named;
  if (place.kind === "area") {
    const area = ncrMap.areas.find((a) => a.id === place.id);
    if (!area) return "south-delhi";
    const city = BY_CITY[area.cityId];
    if (city) return city;
    const near = area.nearestStationIds.map((id) => coords.get(id)).find((c) => c !== undefined);
    return near ? districtAt(near.x, near.y) : "south-delhi";
  }
  if (place.kind === "hub") {
    const hub = ncrMap.hubs.find((h) => h.id === place.id);
    if (!hub) return "south-delhi";
    return BY_CITY[hub.cityId] ?? districtAt(hub.x, hub.y);
  }
  const at = coords.get(place.id);
  return at ? districtAt(at.x, at.y) : "south-delhi";
}
