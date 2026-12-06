const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

// Lets release builds send plain http, which Android blocks by default; debug builds already allow it.
// WHY: Android cannot allow it for private addresses only, so the app keeps it to this phone and the local network
// itself: AI base URLs through `isPlainHttpToPublicHost`, and sync through its own https rule (AI-PROVIDERS.md
// §Mobile App, SYNC.md §Servers). Do not drop those checks while this plugin is listed.
module.exports = function withCleartextTraffic(config) {
  return withAndroidManifest(config, (modConfig) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(modConfig.modResults).$["android:usesCleartextTraffic"] = "true";
    return modConfig;
  });
};
