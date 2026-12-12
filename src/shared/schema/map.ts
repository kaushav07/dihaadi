import { z } from "zod";

/** Stable kebab-case id, e.g. `rajiv-chowk`. Ids are referenced across files, so never rename one. */
export const MapId = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "must be kebab-case");

/** Stylised grid position: 0-1000 on both axes, roughly geographic (x grows east, y grows south). */
const coordinate = z.number().int().min(0).max(1000);

export const CitySchema = z.object({
  id: MapId,
  name: z.string().min(1),
  state: z.string().min(1),
  x: coordinate,
  y: coordinate,
});

export const StationSchema = z.object({
  id: MapId,
  name: z.string().min(1),
  /** Old or informal names people still use (e.g. "Udyog Bhawan"). */
  aliases: z.array(z.string().min(1)).optional(),
  x: coordinate,
  y: coordinate,
});

export const MetroLineSchema = z.object({
  id: MapId,
  name: z.string().min(1),
  colour: z.string().regex(/^#[0-9A-F]{6}$/, "must be #RRGGBB in upper case"),
  operator: z.string().min(1),
  /** Set when this is a branch run as part of another line (e.g. the Blue Line's Vaishali branch). */
  branchOf: MapId.optional(),
  /**
   * Station ids in running order. An interchange is the same id on more than one line.
   * A line may end at a station it already passed, which closes a loop (Pink Line, Rapid Metro).
   */
  stations: z.array(MapId).min(2),
});

/** A walk between two stations that are not on a shared line, e.g. Noida Sector 51 to Noida Sector 52. */
export const WalkingLinkSchema = z.object({
  from: MapId,
  to: MapId,
  note: z.string().min(1),
});

/**
 * A place's street, as a key: `area:<id>`, `hub:<id>` or `station:<id>` (the same key a Home Area's
 * street has, see `streetKey` in shared/travel.ts).
 */
export const StreetKey = z.string().regex(/^(area|hub|station):[a-z0-9]+(-[a-z0-9]+)*$/, "must be <kind>:<id>");

/**
 * Two streets that really are next door to each other in Delhi NCR, walked between through an exit
 * at the street's edge (Lajpat Nagar to Defence Colony). `metres` is the real walk, for its time.
 */
export const StreetWalkSchema = z.object({
  a: StreetKey,
  b: StreetKey,
  metres: z.number().int().min(100).max(3000),
  note: z.string().min(1),
});
export type StreetWalk = z.infer<typeof StreetWalkSchema>;

/** A place where a Home can be. */
export const AreaSchema = z.object({
  id: MapId,
  name: z.string().min(1),
  cityId: MapId,
  nearestStationIds: z.array(MapId).min(1),
  /**
   * Where the Area itself is, when it is not right by its first station (Defence Colony sits
   * between Lajpat Nagar and Jangpura). Used to point street exits the right way.
   */
  x: coordinate.optional(),
  y: coordinate.optional(),
});

/** A work hub where Companies have offices. */
export const HubSchema = z.object({
  id: MapId,
  name: z.string().min(1),
  cityId: MapId,
  x: coordinate,
  y: coordinate,
  nearestStationIds: z.array(MapId).min(1),
});

export const NcrMapSchema = z.object({
  cities: z.array(CitySchema),
  stations: z.array(StationSchema),
  lines: z.array(MetroLineSchema),
  walkingLinks: z.array(WalkingLinkSchema),
  areas: z.array(AreaSchema),
  hubs: z.array(HubSchema),
});

export type City = z.infer<typeof CitySchema>;
export type Station = z.infer<typeof StationSchema>;
export type MetroLine = z.infer<typeof MetroLineSchema>;
export type WalkingLink = z.infer<typeof WalkingLinkSchema>;
export type Area = z.infer<typeof AreaSchema>;
export type Hub = z.infer<typeof HubSchema>;
export type NcrMap = z.infer<typeof NcrMapSchema>;
