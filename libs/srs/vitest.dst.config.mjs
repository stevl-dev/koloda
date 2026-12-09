import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const __dirname = dirname(fileURLToPath(import.meta.url));

// WHY: ICU reads the timezone when the process starts. A fork is a new process
// that starts with TZ already set; a thread keeps the parent timezone.
export default defineConfig({
  cacheDir: resolve(__dirname, "../../node_modules/.vite/libs/srs-dst"),
  resolve: {
    tsconfigPaths: true,
    alias: {
      "@lingui/core/macro": resolve(__dirname, "../../tools/test/mocks/lingui-core-macro.ts"),
    },
  },
  test: {
    pool: "forks",
    maxWorkers: 1,
    // WHY: a busy CI runner runs tests several times slower than a laptop; the timeout is for catching hangs.
    testTimeout: process.env.CI ? 30_000 : 5_000,
    environment: "node",
    include: ["libs/srs/src/**/*.dst.test.ts"],
    setupFiles: [resolve(__dirname, "src/test-setup.ts")],
    env: {
      TZ: "America/New_York",
    },
  },
});
