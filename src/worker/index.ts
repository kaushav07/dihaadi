import { exports } from "cloudflare:workers";
import { createApp } from "./app";
import { oauthProviderFromEnv } from "./auth/providers";
import { getDb } from "./db";
import type { Presence } from "./presence";

export { Presence } from "./presence";

// cf's inferred export types reference this file, so name the namespace type
// explicitly instead of relying on inference (which would be circular).
const presence = exports.Presence as unknown as DurableObjectNamespace<Presence>;

const app = createApp({
  presence: (location) => presence.getByName(location),
  db: (env) => getDb(env.DB),
  oauth: oauthProviderFromEnv,
  now: Date.now,
  newId: () => crypto.randomUUID(),
  meter: import.meta.env.DEV ? {} : undefined,
});

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
