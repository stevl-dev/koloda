const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// WORKAROUND: `ollama` publishes its Node build as the package root, which imports `node:fs`, and its fetch-only build
// as `ollama/browser`, with no `react-native` or `browser` condition to pick it. `@koloda/ai` and `ai-sdk-ollama`'s
// default build import the root, so the phone's bundle would fail; it takes the fetch-only build instead.
config.resolver.resolveRequest = (context, moduleName, platform) =>
  context.resolveRequest(context, moduleName === "ollama" ? "ollama/browser" : moduleName, platform);

module.exports = config;
