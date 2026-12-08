import type * as ReactNative from "react-native";

// WHY: expo-audio and expo-video reach their native players when imported, which Jest does not have, and every screen
// that shows a card imports them. Here they are inert; a suite that tests playback mocks them itself
// (`cards/card-media.test.tsx`).
jest.mock("expo-audio", () => ({
  useAudioPlayer: () => ({ play: () => {}, pause: () => {}, seekTo: () => Promise.resolve() }),
  useAudioPlayerStatus: () => ({ playing: false, currentTime: 0, duration: 0, error: null }),
}));

jest.mock("expo-video", () => {
  const { View } = jest.requireActual<typeof ReactNative>("react-native");
  return {
    useVideoPlayer: () => ({ play: () => {}, addListener: () => ({ remove: () => {} }) }),
    VideoView: View,
  };
});
