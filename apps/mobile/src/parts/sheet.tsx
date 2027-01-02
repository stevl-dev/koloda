import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AccessibilityInfo, BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { ViewInstance } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { useAppColors } from "../colors";
import { usePartColors } from "../part-colors";
import { useReduceMotion } from "../reduce-motion";
import { useKeyboardHeight } from "./keyboard";
import { Layer } from "./layers";
import { takeOpener } from "./opener";

const DURATION = 220;

// A drag this far down, or a flick this fast in points a second, closes the sheet.
const CLOSE_DISTANCE = 80;
const CLOSE_VELOCITY = 800;

// Farther than any sheet is high, so one that is not measured yet is off the screen.
const OFF_SCREEN = 2000;

export type SheetProps = {
  isOpen: boolean;
  /** Names the sheet to a screen reader, and shows as its title unless `isTitleHidden`. */
  title: string;
  isTitleHidden?: boolean;
  /** Back, a tap beside the sheet, and a swipe down. */
  onClose: () => void;
  children: ReactNode;
};

/** A sheet over the whole app. It stays mounted until it has slid away. */
export function Sheet({ isOpen, ...surface }: SheetProps) {
  const [isShown, setIsShown] = useState(isOpen);
  if (isOpen && !isShown) setIsShown(true);
  if (!isShown) return null;

  return (
    <Layer>
      <SheetSurface isOpen={isOpen} onHidden={() => setIsShown(false)} {...surface} />
    </Layer>
  );
}

type SheetSurfaceProps = SheetProps & {
  onHidden: () => void;
};

function SheetSurface({ isOpen, title, isTitleHidden = false, onClose, onHidden, children }: SheetSurfaceProps) {
  const { text } = useAppColors();
  const { scrim, sheet, handle } = usePartColors();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const keyboardHeight = useKeyboardHeight();
  const headRef = useRef<ViewInstance>(null);
  const shown = useSharedValue(0);
  const drag = useSharedValue(0);
  const height = useSharedValue(OFF_SCREEN);
  const [isIn, setIsIn] = useState(false);

  useBackPress(isOpen, onClose);
  // WHY: a screen reader cannot focus the title while the sheet is off the screen. It then chooses a control itself,
  // which can be the button that deletes.
  useScreenReaderFocus(isOpen && isIn, headRef);
  // WHY: the keyboard of a field behind the sheet would stay over it. A field of the sheet's own takes the focus later,
  // in its own effect after this one.
  useLayoutEffect(() => Keyboard.dismiss(), []);

  const hide = useRef(onHidden);
  hide.current = onHidden;
  useEffect(() => {
    const finish = () => (isOpen ? setIsIn(true) : hide.current());
    // WHY: a sheet that opens again while it slides away may have been dragged down.
    if (isOpen) drag.value = 0;
    shown.value = withTiming(isOpen ? 1 : 0, { duration: DURATION, reduceMotion }, (isFinished) => {
      if (isFinished) scheduleOnRN(finish);
    });
  }, [drag, isOpen, reduceMotion, shown]);

  const pan = usePanGesture({
    activeOffsetY: 10,
    onUpdate: ({ translationY }) => {
      drag.value = Math.max(0, translationY);
    },
    onDeactivate: ({ translationY, velocityY }) => {
      if (translationY > CLOSE_DISTANCE || velocityY > CLOSE_VELOCITY) scheduleOnRN(onClose);
      else drag.value = withTiming(0, { duration: DURATION, reduceMotion });
    },
  });
  const scrimStyle = useAnimatedStyle(() => ({ opacity: shown.value }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: drag.value + (1 - shown.value) * height.value }],
  }));

  return (
    // WHY: a sheet on its way out takes no tap, so a second one cannot confirm a question twice.
    <View pointerEvents={isOpen ? "auto" : "none"} style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: scrim }, scrimStyle]}>
        {/* WHY: hidden from a screen reader, which closes the sheet with Back. */}
        <Pressable importantForAccessibility="no" accessible={false} style={styles.fill} onPress={onClose} />
      </Animated.View>
      <View
        pointerEvents="box-none"
        style={[
          styles.place,
          { paddingTop: insets.top, paddingBottom: keyboardHeight > 0 ? keyboardHeight + insets.bottom : 0 },
        ]}
      >
        <Animated.View
          accessibilityViewIsModal
          onLayout={({ nativeEvent }) => {
            height.value = nativeEvent.layout.height;
          }}
          style={[styles.sheet, { backgroundColor: sheet }, sheetStyle]}
        >
          {/* WHY: only the top of the sheet drags it, so a drag on a long sheet's content scrolls. */}
          <GestureDetector gesture={pan}>
            <View
              ref={headRef}
              accessible
              accessibilityRole="header"
              accessibilityLabel={title}
              collapsable={false}
              style={styles.head}
            >
              <View style={[styles.handle, { backgroundColor: handle }]} />
              {!isTitleHidden && <Text style={[styles.title, { color: text }]}>{title}</Text>}
            </View>
          </GestureDetector>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={styles.content}
            contentContainerStyle={[
              styles.contentInside,
              { paddingBottom: 16 + (keyboardHeight > 0 ? 0 : insets.bottom) },
            ]}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </View>
  );
}

/** Takes the back button and the back gesture while `isActive`, before the screens do. */
export function useBackPress(isActive: boolean, onBack: () => void) {
  const handler = useRef(onBack);
  handler.current = onBack;

  useEffect(() => {
    if (!isActive) return;
    // WHY: the last listener added is asked first, so of two open layers the top one closes.
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      handler.current();
      return true;
    });
    return () => subscription.remove();
  }, [isActive]);
}

// Moves a screen reader to `target` while `isOpen`, and back to the control that opened the layer after it.
export function useScreenReaderFocus(isOpen: boolean, target: { current: ViewInstance | null }) {
  const [opener] = useState(takeOpener);

  useEffect(() => {
    if (isOpen && target.current) AccessibilityInfo.sendAccessibilityEvent(target.current, "focus");
  }, [isOpen, target]);
  useEffect(
    () => () => {
      // WHY: a screen reader cannot focus the control until the layer above it is gone.
      if (!opener) return;
      requestAnimationFrame(() => {
        // WHY: an answer can close the screen that asked, and the control with it.
        if (opener.isConnected) AccessibilityInfo.sendAccessibilityEvent(opener, "focus");
      });
    },
    [opener],
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  place: { flex: 1, justifyContent: "flex-end" },
  sheet: { flexShrink: 1, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  head: { paddingTop: 12, paddingHorizontal: 20, paddingBottom: 12, gap: 20 },
  handle: { alignSelf: "center", width: 32, height: 4, borderRadius: 2 },
  title: { fontSize: 22, lineHeight: 30, fontWeight: "700", letterSpacing: -0.4 },
  content: { flexGrow: 0, flexShrink: 1 },
  contentInside: { paddingHorizontal: 20, gap: 12 },
});
