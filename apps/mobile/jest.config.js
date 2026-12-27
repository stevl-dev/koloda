const { resolve } = require("node:path");
const { transformIgnorePatterns } = require("jest-expo/jest-preset");

// WHY: Metro bundles ESM-only packages as they are, but Jest runs CommonJS, so the ESM-only packages the shared
// libs import must go through Babel too.
const esmOnly = ["uuid", "marked", "immer", "ai", "@ai-sdk", "@workflow", "@tanstack/highlight"];

module.exports = {
  preset: "jest-expo",
  // WHY: CI keeps this directory between runs, and Jest's default path under the temp directory carries the user's id.
  cacheDirectory: resolve(__dirname, "../../node_modules/.cache/jest-mobile"),
  testMatch: ["<rootDir>/src/**/*.test.ts?(x)"],
  setupFiles: ["<rootDir>/src/test/jest-setup.ts"],
  // WHY: CI runs these suites beside the Rust checks, and a file's first test pays for transforming and rendering
  // React Native cold; that has passed Jest's default 5 s on a busy runner while taking about 1 s locally.
  testTimeout: 15_000,
  // WHY: the native network module is missing under Jest; the package ships this mock for it.
  moduleNameMapper: {
    "^@react-native-community/netinfo$": require.resolve("@react-native-community/netinfo/jest/netinfo-mock.js"),
  },
  transformIgnorePatterns: [
    transformIgnorePatterns[0].replace("(?!(", `(?!(${esmOnly.join("|")}|`),
    ...transformIgnorePatterns.slice(1),
  ],
};
