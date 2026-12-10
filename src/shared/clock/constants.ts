/** Milliseconds in one real day. One real day is one game month. */
export const REAL_DAY_MS = 86_400_000;

/** Game time inside a game day is always 24 game hours of 60 game minutes. */
export const GAME_HOURS_PER_DAY = 24;
export const GAME_MINUTES_PER_HOUR = 60;
export const GAME_MS_PER_DAY = 86_400_000;

export const MONTHS_PER_YEAR = 12;

/**
 * The World Clock epoch: real 2027-01-01T00:00:00Z is game 2027-01-01 00:00.
 * Real day N after the epoch is game month N after January 2027, so the
 * clock is a pure function of the real timestamp (ADR 0003).
 */
export const WORLD_EPOCH_REAL_MS = Date.UTC(2027, 0, 1);
export const WORLD_EPOCH_GAME_YEAR = 2027;
