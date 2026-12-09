import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // WHY: a busy CI runner runs tests several times slower than a laptop; the timeout is for catching hangs.
    testTimeout: process.env.CI ? 30_000 : 5_000,
    environment: "node",
    include: ["apps/electron/src/**/*.test.ts"],
  },
});
