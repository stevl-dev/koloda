import type { NativeStackNavigationOptions } from "expo-router/native-stack";

// WORKAROUND: on iOS 26 and later, expo-router draws the Liquid Glass header, which is transparent, whenever a screen
// sets no header background, and react-native-screens then lays the content under it. Only scroll views inside the
// native tabs inset themselves, so every screen pushed on the root stack started under the bar. An opaque header makes
// react-native-screens inset the content below it, as on Android and older iOS.
export const stackScreenOptions: NativeStackNavigationOptions = { headerTransparent: false };
