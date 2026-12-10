/**
 * How dark the map is at an hour of the World Clock: 0 at early afternoon, 1 deep in the
 * night, easing through dusk and dawn. Drives the sea, land and window-light tints.
 */
export function nightness(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const v = (-Math.cos(((h - 13) / 24) * Math.PI * 2) + 0.35) / 1.1;
  return Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
}
