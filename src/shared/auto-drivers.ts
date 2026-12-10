import data from "../../data/world/auto-drivers.json";
import type { HaggleOutcome } from "./ride";
import { type AutoDrivers, autoDriversSchema } from "./schema/ride";

/** Auto drivers' lines, validated. Throws at load if the data is invalid. */
export const autoDrivers = autoDriversSchema.parse(data);

/** A line from a list; the same `pick` always gives the same line. */
export function driverLine(list: string[], pick: number, vars: { place?: string; fare?: number } = {}): string {
  const line = list[Math.abs(Math.floor(pick)) % list.length] as string;
  return line
    .replaceAll("{place}", vars.place ?? "")
    .replaceAll("{fare}", vars.fare === undefined ? "" : vars.fare.toLocaleString("en-IN"));
}

export function driverName(driver: number): string {
  return autoDrivers.names[driver % autoDrivers.names.length] as string;
}

/** Which list the driver answers from after an offer. */
export function outcomeLines(outcome: HaggleOutcome): AutoDrivers[keyof AutoDrivers] {
  if (outcome === "agreed") return autoDrivers.agreed;
  if (outcome === "meter-kharab") return autoDrivers.meterKharab;
  if (outcome === "refused") return autoDrivers.refused;
  return autoDrivers.ask;
}
