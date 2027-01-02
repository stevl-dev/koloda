import type { ScrollViewProps } from "react-native";

/** The scroll handler that tells Android's header whether content is under it; iPhone's system header sees it itself. */
export function useHeaderScroll(): ScrollViewProps["onScroll"] {
  return undefined;
}
