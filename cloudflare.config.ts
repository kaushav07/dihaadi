import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "dihaadi",
    compatibilityDate: "2026-11-01",
    entrypoint: "src/worker/index.ts",
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      // D1 migrations live in ./migrations (the default).
      // Placeholder id for local dev; the real database is created with deploys in #2.
      DB: bindings.d1({
        name: "dihaadi",
        id: "00000000-0000-0000-0000-000000000000",
      }),
    },
    exports: {
      // One instance per location (office, metro station); reached via ctx.exports.Presence.
      Presence: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
