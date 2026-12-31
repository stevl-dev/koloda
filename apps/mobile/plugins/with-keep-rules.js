const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { CodeGenerator, withDangerousMod } = require("expo/config-plugins");

// WORKAROUND: rules for classes that libraries reach by reflection and whose own rules keep too little for R8. Without
// them only release builds fail.
// - `room-runtime` 2.6.1 names its databases without their constructors, which R8 removes since version 9 of the Android
//   Gradle plugin. WorkManager opens such a database when the app starts, so the app crashed at launch.
// - `uniffi-bindgen-react-native` names only the members of the vault's Kotlin bindings, so R8 drops the annotations of
//   the classes, where JNA reads the order of the fields. The vault then did not register.
const RULES = `-keepclassmembers class * extends androidx.room.RoomDatabase {
    void <init>();
}
-keep class uniffi.koloda_mobile_vault.** { *; }`;

// Adds R8 keep rules to the generated Android project, for release builds.
module.exports = function withKeepRules(config) {
  return withDangerousMod(config, [
    "android",
    (modConfig) => {
      const path = join(modConfig.modRequest.platformProjectRoot, "app", "proguard-rules.pro");
      // INVARIANT: prebuild runs over an existing `android/`, so the rules must not be added twice.
      const { contents } = CodeGenerator.mergeContents({
        tag: "koloda-keep-rules",
        src: readFileSync(path, "utf8"),
        newSrc: RULES,
        anchor: /^# Add any project specific keep options here:/m,
        offset: 1,
        comment: "#",
      });
      writeFileSync(path, contents);
      return modConfig;
    },
  ]);
};
