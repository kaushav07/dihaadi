import type { Weather } from "../../shared/seasons/weather";
import type { Theme } from "../../shared/world/neighbourhood";

/** What kind of place the Player is in, as far as the background sound goes. */
export type Spot =
  | "street"
  | "busy-street"
  | "market"
  | "park"
  | "landmark"
  | "mall"
  | "concourse"
  | "platform"
  | "office"
  | "shop"
  | "cinema"
  | "home"
  | "map";

/** The synthesised loops the ambience is mixed from. */
export type Layer =
  | "traffic"
  | "horns"
  | "crowd"
  | "birds"
  | "crickets"
  | "hall"
  | "rumble"
  | "ac"
  | "keys"
  | "muzak"
  | "fan"
  | "rain";

/** Each layer's level, 0-1; a missing layer is silent. */
export type Mix = Partial<Record<Layer, number>>;

export function streetSpot(theme: Theme): Spot {
  return theme === "residential" ? "street" : "busy-street";
}

const GREEN = new Set(["park", "garden", "lake", "forest", "ridge", "wildlife", "zoo"]);

/** A Zone: a market, a mall, or a landmark (green ones sound like a park). */
export function zoneSpot(zone: { kind: string; landmark?: { category: string } } | undefined): Spot {
  if (zone?.kind === "market") return "market";
  if (zone?.kind === "mall") return "mall";
  return zone?.landmark && GREEN.has(zone.landmark.category) ? "park" : "landmark";
}

/** A room: a station's concourse or platform, an office, an Outlet, a cinema hall, or Home. */
export function roomSpot(
  kind: "station" | "office" | "outlet" | "cinema" | "home",
  level: "concourse" | "platform" = "concourse",
): Spot {
  if (kind === "station") return level;
  if (kind === "outlet") return "shop";
  return kind;
}

const OPEN_AIR = new Set<Spot>(["street", "busy-street", "market", "park", "landmark"]);

/** Out under the sky: the rain is loud and festival music carries. */
export function isOpenAir(spot: Spot): boolean {
  return OPEN_AIR.has(spot);
}

/** How much rain comes through indoors (windows, a roof overhead), or none at all (a sealed mall). */
const RAIN_INSIDE: Partial<Record<Spot, number>> = {
  platform: 0.6,
  concourse: 0.25,
  office: 0.25,
  shop: 0.3,
  home: 0.4,
};

type Time = "dawn" | "day" | "dusk" | "night";

function timeOf(hour: number): Time {
  if (hour >= 5 && hour < 11) return "dawn";
  if (hour >= 11 && hour < 18) return "day";
  if (hour >= 18 && hour < 21) return "dusk";
  return "night";
}

function base(spot: Spot, time: Time): Mix {
  const night = time === "night";
  switch (spot) {
    case "street":
    case "busy-street": {
      const busy = spot === "busy-street";
      return {
        traffic: (busy ? 0.7 : 0.45) * (night ? 0.35 : 1),
        horns: (busy ? 0.5 : 0.3) * (night ? 0.15 : 1),
        crowd: night ? 0.03 : busy ? 0.3 : 0.15,
        ...(time === "dawn" ? { birds: busy ? 0.1 : 0.3 } : {}),
        ...(night ? { crickets: busy ? 0.1 : 0.3 } : {}),
      };
    }
    case "market":
      return { crowd: night ? 0.3 : 0.75, traffic: 0.15, horns: night ? 0.03 : 0.12 };
    case "park":
      return {
        traffic: 0.05,
        ...(night ? {} : { crowd: time === "dusk" ? 0.15 : 0.1 }),
        ...(time === "dawn"
          ? { birds: 0.75 }
          : time === "day"
            ? { birds: 0.4 }
            : time === "dusk"
              ? { birds: 0.15 }
              : {}),
        ...(time === "dusk" ? { crickets: 0.3 } : night ? { crickets: 0.6 } : {}),
      };
    case "landmark":
      return {
        traffic: 0.1,
        crowd: night ? 0.05 : 0.3,
        ...(time === "dawn" ? { birds: 0.45 } : time === "day" ? { birds: 0.25 } : {}),
        ...(night ? { crickets: 0.4 } : {}),
      };
    case "mall":
      return { muzak: 0.5, crowd: 0.35, ac: 0.2 };
    case "concourse":
      return { hall: 0.5, crowd: night ? 0.1 : 0.35, rumble: 0.15 };
    case "platform":
      return { hall: 0.35, rumble: 0.45, crowd: night ? 0.08 : 0.2 };
    case "office":
      return { ac: 0.5, keys: night ? 0.1 : 0.4 };
    case "shop":
      return { crowd: 0.25, ac: 0.2, traffic: 0.1 };
    case "cinema":
      return { ac: 0.2 };
    case "home":
      return {
        fan: 0.3,
        traffic: night ? 0.03 : 0.08,
        ...(time === "dawn" ? { birds: 0.12 } : {}),
        ...(night ? { crickets: 0.15 } : {}),
      };
    case "map":
      return {};
  }
}

/**
 * The background sound for a spot at an hour in some weather: which loops play and how loud.
 * Rain is loud out in the open, muffled indoors, and quietens the birds and the crowd.
 */
export function ambienceFor(spot: Spot, at: { hour: number; weather: Weather }): Mix {
  const mix = base(spot, timeOf(((at.hour % 24) + 24) % 24));
  const wet = at.weather === "rain" ? 1 : at.weather === "drizzle" ? 0.5 : 0;
  if (wet === 0 || spot === "map") return mix;
  const through = isOpenAir(spot) ? 1 : (RAIN_INSIDE[spot] ?? 0);
  if (through === 0) return mix;
  const out: Mix = { ...mix, rain: 0.75 * wet * through };
  if (isOpenAir(spot)) {
    if (out.birds) out.birds *= 0.3;
    if (out.crowd) out.crowd *= 0.6;
  }
  return out;
}
