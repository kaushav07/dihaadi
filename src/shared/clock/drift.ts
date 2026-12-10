/**
 * Client drift correction. The server's clock is the truth: the client
 * measures `serverNow - clientNow` once (ideally at the midpoint of a round
 * trip) and adds it to its own clock to get the World Clock's "now".
 */
export function clockOffset(serverNowMs: number, clientNowMs: number): number {
  return serverNowMs - clientNowMs;
}

/** Corrected real "now" in ms, given a measured offset. */
export function correctedNow(offsetMs: number, clientNowMs: number): number {
  return clientNowMs + offsetMs;
}
