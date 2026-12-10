import { exports } from "cloudflare:workers";
import { createApp, identifyFromQuery } from "./app";
import type { Presence } from "./presence";

export { Presence } from "./presence";

// cf's inferred export types reference this file, so name the namespace type
// explicitly instead of relying on inference (which would be circular).
const presence = exports.Presence as unknown as DurableObjectNamespace<Presence>;

const app = createApp({
  presence: (location) => presence.getByName(location),
  identify: identifyFromQuery,
});

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
