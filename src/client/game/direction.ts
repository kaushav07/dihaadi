export type Direction = "down" | "left" | "right" | "up";

/** Facing for a velocity; keeps `fallback` when standing still. Horizontal wins ties. */
export function directionFromVelocity(vx: number, vy: number, fallback: Direction = "down"): Direction {
  if (vx === 0 && vy === 0) return fallback;
  if (Math.abs(vx) >= Math.abs(vy)) return vx < 0 ? "left" : "right";
  return vy < 0 ? "up" : "down";
}
