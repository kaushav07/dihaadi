/** Milliseconds in one real day. One real day is one game month. */
export const REAL_DAY_MS = 86_400_000;

/** Game time inside a game day is always 24 game hours of 60 game minutes. */
export const GAME_HOURS_PER_DAY = 24;
export const GAME_MINUTES_PER_HOUR = 60;
export const GAME_MS_PER_DAY = 86_400_000;

export const MONTHS_PER_YEAR = 12;

/**
 * The World Clock epoch: real 2026-12-01T00:00:00Z is game 1 Jan 2026 00:00.
 * Real day N after the epoch is game month N after January of WORLD_EPOCH_GAME_YEAR, so the
 * clock is a pure function of the real timestamp (ADR 0003). The epoch is placed so that
 * real 12 Dec 2026 (the day this clock was re-anchored) is game December 2026: a new player
 * starts in the real month and year, and the clock then runs one game month per real day.
 */
export const WORLD_EPOCH_GAME_YEAR = 2026;
export const WORLD_EPOCH_REAL_MS = Date.UTC(2026, 11, 1);
