import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { StyleProp, ViewInstance, ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppColors } from "../colors";
import { usePartColors } from "../part-colors";
import { Icon } from "./icon";
import { useKeyboardHeight } from "./keyboard";
import { Layer, useLayers } from "./layers";
import { rememberPress } from "./opener";
import { Sheet, useBackPress, useScreenReaderFocus } from "./sheet";

// With more choices than this, the select opens as a sheet.
const POPOVER_CHOICES = 5;

const POPOVER_GAP = 4;

export type Choice = { value: string; label: string };

export type SelectProps = {
  label: string;
  choices: readonly Choice[];
  value: string;
  isDisabled?: boolean;
  onChange: (value: string) => void;
  style?: StyleProp<ViewStyle>;
};

export function Select({ label, choices, value, isDisabled = false, onChange, style }: SelectProps) {
  const ref = useRef<ViewInstance>(null);
  const { muted, surface, text } = useAppColors();
  const { edge, popoverOn } = usePartColors();
  const [isOpen, setIsOpen] = useState(false);
  const chosen = choices.find((choice) => choice.value === value)?.label ?? "";
  const close = () => setIsOpen(false);
  const choose = (next: string) => {
    close();
    if (next !== value) onChange(next);
  };

  return (
    <>
      <Pressable
        ref={ref}
        collapsable={false}
        accessibilityRole="combobox"
        accessibilityLabel={label}
        accessibilityValue={{ text: chosen }}
        accessibilityState={{ disabled: isDisabled, expanded: isOpen }}
        disabled={isDisabled}
        onPress={(event) => {
          rememberPress(event);
          // WHY: a popover has no room over the keyboard of a field above the select.
          Keyboard.dismiss();
          setIsOpen(true);
        }}
        style={({ pressed }) => [
          styles.select,
          { borderColor: edge, backgroundColor: pressed || isOpen ? popoverOn : surface },
          style,
        ]}
      >
        <Text numberOfLines={1} style={[styles.value, { color: isDisabled ? muted : text }]}>
          {chosen}
        </Text>
        <Icon name="part_chevron" size={16} rotate="90deg" color={muted} />
      </Pressable>
      {choices.length > POPOVER_CHOICES ? (
        <Sheet isOpen={isOpen} title={label} onClose={close}>
          <Options label={label} choices={choices} value={value} isInSheet onChoose={choose} />
        </Sheet>
      ) : (
        isOpen && (
          <Layer>
            <Popover anchor={ref} onClose={close}>
              <Options label={label} choices={choices} value={value} onChoose={choose} />
            </Popover>
          </Layer>
        )
      )}
    </>
  );
}

type OptionsProps = {
  label: string;
  choices: readonly Choice[];
  value: string;
  isInSheet?: boolean;
  onChoose: (value: string) => void;
};

function Options({ label, choices, value, isInSheet = false, onChoose }: OptionsProps) {
  const { muted, text } = useAppColors();
  const { popoverOn } = usePartColors();

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={isInSheet && styles.sheetOptions}>
      {choices.map((choice) => {
        const isChosen = choice.value === value;
        return (
          <Pressable
            key={choice.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: isChosen }}
            onPress={() => onChoose(choice.value)}
            style={({ pressed }) => [
              styles.option,
              isInSheet && styles.sheetOption,
              (isChosen || pressed) && { backgroundColor: popoverOn },
            ]}
          >
            <Text
              style={[styles.optionLabel, isInSheet && styles.strong, { color: isChosen || isInSheet ? text : muted }]}
            >
              {choice.label}
            </Text>
            {isChosen && <Icon name="part_check" size={20} color={text} />}
          </Pressable>
        );
      })}
    </View>
  );
}

type Anchor = { left: number; top: number; width: number; height: number };

type PopoverProps = {
  anchor: RefObject<ViewInstance | null>;
  onClose: () => void;
  children: ReactNode;
};

/** Opens in place, under the control it belongs to, or above it where there is more room. */
function Popover({ anchor, onClose, children }: PopoverProps) {
  const { popover, popoverEdge, shadow } = usePartColors();
  const { rootRef } = useLayers();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const boxRef = useRef<ViewInstance>(null);
  const [place, setPlace] = useState<Anchor | null>(null);
  const [rootHeight, setRootHeight] = useState(window.height);

  useBackPress(true, onClose);
  useScreenReaderFocus(place !== null, boxRef);
  // WHY: measured from the root the layers share, since the window's own origin can differ from it. The window's
  // size and the keyboard's height are dependencies, since either moves the control.
  useLayoutEffect(() => {
    if (!anchor.current || !rootRef.current) return;
    anchor.current.measureLayout(rootRef.current, (left, top, width, height) => setPlace({ left, top, width, height }));
  }, [anchor, rootRef, window.width, window.height, keyboardHeight]);

  const below = place ? rootHeight - insets.bottom - (place.top + place.height) - 2 * POPOVER_GAP : 0;
  const above = place ? place.top - insets.top - 2 * POPOVER_GAP : 0;
  const [boxHeight, setBoxHeight] = useState(0);
  const opensUp = boxHeight > below && above > below;

  return (
    <View style={styles.fill} onLayout={({ nativeEvent }) => setRootHeight(nativeEvent.layout.height)}>
      <Pressable importantForAccessibility="no" accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
      <View
        ref={boxRef}
        collapsable={false}
        style={[
          styles.popover,
          { backgroundColor: popover, borderColor: popoverEdge, boxShadow: `0 8px 24px ${shadow}` },
          // WHY: invisible until it is known where the control is, so it never shows in the corner for a frame.
          place === null
            ? styles.unplaced
            : {
                left: place.left,
                width: place.width,
                maxHeight: opensUp ? above : below,
                ...(opensUp
                  ? { bottom: rootHeight - place.top + POPOVER_GAP }
                  : { top: place.top + place.height + POPOVER_GAP }),
              },
        ]}
      >
        <ScrollView
          // WHY: the content's own height, not the box's, which the room already limits.
          onContentSizeChange={(_width, height) => setBoxHeight(height + 2 * (POPOVER_EDGE + POPOVER_PADDING))}
        >
          {children}
        </ScrollView>
      </View>
    </View>
  );
}

const POPOVER_EDGE = 2;
const POPOVER_PADDING = 4;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  select: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    minHeight: 52,
    paddingHorizontal: 14,
    borderWidth: 2,
    borderRadius: 12,
  },
  value: { flexShrink: 1, fontSize: 16, lineHeight: 24 },
  popover: { position: "absolute", padding: POPOVER_PADDING, borderWidth: POPOVER_EDGE, borderRadius: 18 },
  unplaced: { opacity: 0 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  optionLabel: { flexShrink: 1, fontSize: 16, lineHeight: 24 },
  strong: { fontWeight: "500" },
  // WHY: the labels line up with the sheet's title, and the chosen row's fill reaches past them.
  sheetOptions: { marginHorizontal: -12 },
  sheetOption: { minHeight: 52 },
});
