import { DurableObject } from "cloudflare:workers";

/**
 * One instance per location (an office or a metro station).
 * Live presence over WebSockets arrives in #22; for now it only answers pings.
 */
export class Presence extends DurableObject<Env> {
  async ping(): Promise<string> {
    return "pong";
  }
}
