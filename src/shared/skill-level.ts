/**
 * Skill levels are stored as fractions (XP earned from Work Items). Players see
 * the whole level they have reached and how far they are towards the next one.
 */
export function displayLevel(level: number): number {
  return Math.floor(level);
}

/** Percent of the way from the current whole level to the next, 0 to 99. */
export function levelProgress(level: number): number {
  return Math.min(99, Math.floor((level - Math.floor(level)) * 100 + 1e-9));
}

/** "3" for a whole level, "3 (45%)" part way to the next one. */
export function formatLevel(level: number): string {
  const progress = levelProgress(level);
  return progress > 0 ? `${displayLevel(level)} (${progress}%)` : `${displayLevel(level)}`;
}
