import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  cacheDir: resolve(__dirname, "../../node_modules/.vite/libs/native-host"),
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    // WHY: a busy CI runner runs tests several times slower than a laptop; the timeout is for catching hangs.
    testTimeout: process.env.CI ? 30_000 : 5_000,
    environment: "node",
    include: ["libs/native-host/src/**/*.test.ts"],
  },
});
