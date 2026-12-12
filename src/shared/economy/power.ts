import { addGameMinutes, REAL_DAY_MS, realToGame } from "../clock";
import { seededRng } from "../world/random";

/**
 * Power cuts and the inverter. Cuts are a pure function of the city and the World Clock hour,
 * so every Player in a city sees the same cut at the same time and nothing is stored. Rare in
 * Delhi, more in Ghaziabad and Greater Noida, worst in summer.
 */

/** Chance that a game day has a cut, [rest of the year, summer]. */
export const CUT_CHANCE: Readonly<Record<string, readonly [number, number]>> = {
  delhi: [0.04, 0.12],
  noida: [0.1, 0.3],
  gurugram: [0.1, 0.3],
  faridabad: [0.15, 0.4],
  ghaziabad: [0.25, 0.6],
  meerut: [0.3, 0.65],
  "greater-noida": [0.25, 0.65],
};

export type CutWindow = { start: number; hours: number };

/** The cuts on a game day: at most two, each 1-3 game hours (longer in the worse cities). */
export function cutsOn(cityId: string, date: { year: number; month: number; day: number }): CutWindow[] {
  const [rest, summer] = CUT_CHANCE[cityId] ?? [0.1, 0.3];
  const hot = date.month >= 4 && date.month <= 9;
  const p = hot ? summer : rest;
  const rng = seededRng(`cut:${cityId}:${date.year}-${date.month}-${date.day}`);
  const out: CutWindow[] = [];
  for (let i = 0; i < 2; i++) {
    if (!rng.chance(i === 0 ? p : p / 3)) break;
    const long = p > 0.3 ? 3 : 2;
    out.push({ start: rng.int(6, 22), hours: rng.int(1, long) });
  }
  return out;
}

export function isPowerCut(cityId: string, realMs: number): boolean {
  const t = realToGame(realMs);
  return cutsOn(cityId, t).some((w) => t.hour >= w.start && t.hour < w.start + w.hours);
}

export const INVERTER_PRICE = 18_500;
export const RO_PRICE = 12_000;
/** Battery points per game hour: a full battery runs 5 hours of cut; it charges back in 10. */
export const INVERTER_DRAIN = 20;
export const INVERTER_CHARGE = 10;
/** How far back the battery is simulated; older history is forgotten (it would be full by now). */
const LOOKBACK_HOURS = 48;

/**
 * The inverter battery (0-100) at `now`: full when bought, drained by each cut hour, charged
 * otherwise. Worked out on read from the cut schedule, so nothing is stored but the purchase.
 */
export function inverterCharge(cityId: string, boughtAt: number, now: number): number {
  // At least LOOKBACK_HOURS game hours back (a game hour is longest in a 28-day month).
  let t = Math.max(boughtAt, now - (LOOKBACK_HOURS * REAL_DAY_MS) / (28 * 24));
  let charge = 100;
  while (t < now) {
    charge += isPowerCut(cityId, t) ? -INVERTER_DRAIN : INVERTER_CHARGE;
    charge = Math.max(0, Math.min(100, charge));
    t = addGameMinutes(t, 60);
  }
  return charge;
}

export type PowerNow = {
  /** The grid is down right now. */
  cut: boolean;
  /** Battery 0-100, or null with no inverter. */
  inverter: number | null;
  /** Fan and light still on (no cut, or the inverter has charge). */
  lightsOn: boolean;
};

export function powerAt(cityId: string, inverterBoughtAt: number | null, now: number): PowerNow {
  const cut = isPowerCut(cityId, now);
  const inverter = inverterBoughtAt === null ? null : inverterCharge(cityId, inverterBoughtAt, now);
  return { cut, inverter, lightsOn: !cut || (inverter ?? 0) > 0 };
}
