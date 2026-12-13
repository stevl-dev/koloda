const { AndroidConfig, withAndroidManifest, withInfoPlist } = require("expo/config-plugins");

// Lets release builds send plain http to this phone and the local network, which both platforms block by default.
// WHY: the app keeps plain http to this phone and the local network itself: AI base URLs through
// `isPlainHttpToPublicHost`, and sync through its own https rule (AI-PROVIDERS.md §Mobile App, SYNC.md §Servers).
// Do not drop those checks while this plugin is listed.
module.exports = function withCleartextTraffic(config) {
  config = withAndroidManifest(config, (modConfig) => {
    // WHY: Android cannot allow it for private addresses only, so it allows plain http everywhere.
    AndroidConfig.Manifest.getMainApplicationOrThrow(modConfig.modResults).$["android:usesCleartextTraffic"] = "true";
    return modConfig;
  });
  return withInfoPlist(config, (modConfig) => {
    // INVARIANT: these cover the hosts `isLocalOrPrivateHost` accepts: local networking lets through IP addresses,
    // unqualified names, and `.local`; `*.localhost` is a qualified name, so it needs its own exception.
    modConfig.modResults.NSAppTransportSecurity = {
      NSAllowsArbitraryLoads: false,
      NSAllowsLocalNetworking: true,
      NSExceptionDomains: {
        localhost: { NSIncludesSubdomains: true, NSExceptionAllowsInsecureHTTPLoads: true },
      },
    };
    return modConfig;
  });
};
