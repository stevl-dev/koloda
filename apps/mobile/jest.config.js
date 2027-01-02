const { resolve } = require("node:path");
const { transformIgnorePatterns } = require("jest-expo/jest-preset");

// WHY: Metro bundles ESM-only packages as they are, but Jest runs CommonJS, so the ESM-only packages the shared
// libs import must go through Babel too.
const esmOnly = ["uuid", "marked", "immer", "ai", "@ai-sdk", "@workflow", "@tanstack/highlight"];

const shared = {
  // WHY: CI keeps this directory between runs, and Jest's default path under the temp directory carries the user's id.
  cacheDirectory: resolve(__dirname, "../../node_modules/.cache/jest-mobile"),
  setupFiles: ["<rootDir>/src/test/jest-setup.ts"],
  // WHY: the native network module is missing under Jest; the package ships this mock for it.
  moduleNameMapper: {
    "^@react-native-community/netinfo$": require.resolve("@react-native-community/netinfo/jest/netinfo-mock.js"),
  },
  transformIgnorePatterns: [
    transformIgnorePatterns[0].replace("(?!(", `(?!(${esmOnly.join("|")}|`),
    ...transformIgnorePatterns.slice(1),
  ],
};

// WHY: each phone has its own files for the parts that differ (`.android.tsx` beside the plain one), and the preset
// picks which a suite loads. A suite named `*.android.test.tsx` runs as Android, every other one as iOS.

module.exports = {
  // WHY: a file's first test pays for transforming and rendering React Native cold; that has passed Jest's default 5 s
  // on a busy runner while taking about 1 s locally.
  testTimeout: 15_000,
  projects: [
    {
      ...shared,
      displayName: "ios",
      preset: "jest-expo",
      testMatch: ["<rootDir>/src/**/*.test.ts?(x)"],
      testPathIgnorePatterns: ["/node_modules/", "\\.android\\.test\\.tsx?$"],
    },
    {
      ...shared,
      displayName: "android",
      preset: "jest-expo/android",
      testMatch: ["<rootDir>/src/**/*.android.test.ts?(x)"],
      setupFiles: [...shared.setupFiles, "<rootDir>/src/test/jest-setup.android.ts"],
      setupFilesAfterEnv: ["<rootDir>/src/test/jest-after-env.android.ts"],
    },
  ],
};
