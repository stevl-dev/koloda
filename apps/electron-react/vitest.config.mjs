import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@lingui/core/macro": resolve(__dirname, "../../tools/test/mocks/lingui-core-macro.ts"),
    },
  },
  test: {
    pool: "threads",
    maxWorkers: 2,
    // WHY: a busy CI runner runs tests several times slower than a laptop; the timeout is for catching hangs.
    testTimeout: process.env.CI ? 30_000 : 5_000,
    environment: "node",
    include: ["apps/electron-react/src/**/*.test.ts"],
  },
});
