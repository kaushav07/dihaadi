import { defineConfig } from "vitest/config";

export default defineConfig({
  // The every-place playability sweeps take ~5 s when the whole suite runs in parallel.
  test: { include: ["src/**/*.test.ts"], testTimeout: 30_000 },
});
