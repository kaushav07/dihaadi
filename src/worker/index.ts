import { app } from "./app";

export { Presence } from "./presence";

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
