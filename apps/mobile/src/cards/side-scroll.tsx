import { createContext, useContext, useEffect, useState } from "react";
import { ScrollView } from "react-native";
import type { ScrollViewProps } from "react-native";
import { GestureDetector, GestureStateManager, useManualGesture } from "react-native-gesture-handler";
import type { SharedValue } from "react-native-reanimated";

/** Whether the finger is on content that scrolls sideways. A card that swipes provides it, to leave it that drag. */
export const SideScrollTouchContext = createContext<SharedValue<boolean> | null>(null);

/** A sideways scroll view that a swipeable card around it knows about. */
export function SideScroll(props: ScrollViewProps) {
  const isTouched = useContext(SideScrollTouchContext);
  return isTouched ? <TrackedSideScroll {...props} isTouched={isTouched} /> : <ScrollView horizontal {...props} />;
}

type TrackedSideScrollProps = ScrollViewProps & {
  isTouched: SharedValue<boolean>;
};

function TrackedSideScroll({ isTouched, ...props }: TrackedSideScrollProps) {
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  const isWide = content > viewport + 1;

  const touch = useManualGesture({
    enabled: isWide,
    onTouchesDown: () => {
      isTouched.value = true;
    },
    onTouchesUp: (event) => {
      if (event.numberOfTouches > 0) return;
      isTouched.value = false;
      // WHY: a manual gesture does not end by itself.
      GestureStateManager.fail(event.handlerTag);
    },
    // WHY: not `onFinalize`, which iOS does not send when the scroll view takes the touch.
    onTouchesCancel: () => {
      isTouched.value = false;
    },
  });

  // WHY: a formula that leaves the screen under a finger hears of no more touches, and the card would stop swiping.
  useEffect(
    () => () => {
      isTouched.value = false;
    },
    [isTouched],
  );

  return (
    <GestureDetector gesture={touch}>
      <ScrollView
        horizontal
        // WHY: Android's scroll view takes a slow sideways drag even with nothing to scroll, so no swipe could start
        // on a formula that fits.
        scrollEnabled={isWide}
        onLayout={({ nativeEvent }) => setViewport(nativeEvent.layout.width)}
        onContentSizeChange={(width) => setContent(width)}
        {...props}
      />
    </GestureDetector>
  );
}
