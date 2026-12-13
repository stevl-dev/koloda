import type * as ReactNative from "react-native";
import type * as ExpoUi from "./expo-ui";

// WHY: expo-audio and expo-video reach their native players when imported, which Jest does not have, and every screen
// that shows a card imports them. Here they are inert; a suite that tests playback mocks them itself
// (`cards/card-media.test.tsx`).
jest.mock("expo-audio", () => ({
  useAudioPlayer: () => ({ play: () => {}, pause: () => {}, seekTo: () => Promise.resolve() }),
  useAudioPlayerStatus: () => ({ playing: false, currentTime: 0, duration: 0, error: null }),
}));

jest.mock("@expo/ui", () => jest.requireActual<typeof ExpoUi>("./expo-ui").expoUi);
jest.mock(
  "@expo/ui/community/segmented-control",
  () => jest.requireActual<typeof ExpoUi>("./expo-ui").segmentedControl,
);
// WHY: Jest resolves the iOS file, whose SwiftUI picker has no stand-in here; the cross-platform control draws through
// the segmented-control stand-in above and calls `onChange` the same way.
jest.mock("../components/segmented-choice.ios", () => jest.requireActual("../components/segmented-choice.tsx"));

jest.mock("../components/form-header-actions", () => jest.requireActual("./form-header-actions"));
jest.mock("../components/header-button", () => jest.requireActual("./header-button"));
// WHY: the library's own stand-in, which reads zero insets where a test renders no safe-area provider.
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default,
);

jest.mock("expo-video", () => {
  const { View } = jest.requireActual<typeof ReactNative>("react-native");
  return {
    useVideoPlayer: () => ({ play: () => {}, addListener: () => ({ remove: () => {} }) }),
    VideoView: View,
  };
});
