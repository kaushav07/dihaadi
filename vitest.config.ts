import { defineConfig } from "vitest/config";

export default defineConfig({
  // The every-place playability sweeps take 30 s+ when the suite runs in parallel on a busy machine.
  test: { include: ["src/**/*.test.ts"], testTimeout: 120_000 },
});
