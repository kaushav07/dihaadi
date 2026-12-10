import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig(({ mode }) => ({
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
      // OAuth app credentials (docs/setup-oauth.md). Locally they come from .dev.vars.
      GITHUB_CLIENT_ID: bindings.secret(),
      GITHUB_CLIENT_SECRET: bindings.secret(),
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
      // "1" enables POST /api/auth/dev-login. Declared only for local dev, never deployed.
      ...(mode === "development" ? { DEV_LOGIN: bindings.secret() } : {}),
    },
    exports: {
      // One instance per location (office, metro station); reached via ctx.exports.Presence.
      Presence: exports.durableObject({ storage: "sqlite" }),
    },
  },
}));
