import { useNavigation } from "expo-router";
import { useRef } from "react";
import type { ScrollViewProps } from "react-native";

// INVARIANT: call from a screen inside a stack; its header reads `headerShadowVisible`.
export function useHeaderScroll(): ScrollViewProps["onScroll"] {
  const navigation = useNavigation();
  const isScrolled = useRef(false);

  return ({ nativeEvent }) => {
    const next = nativeEvent.contentOffset.y > 0;
    if (next === isScrolled.current) return;
    isScrolled.current = next;
    navigation.setOptions({ headerShadowVisible: next });
  };
}
