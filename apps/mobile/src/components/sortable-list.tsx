import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import type { ReactNode } from "react";
import { Host, Icon } from "@expo/ui";
import { Platform, StyleSheet, Text, View } from "react-native";
import type { AccessibilityActionInfo } from "react-native";
import { useAppColors } from "../colors";
import { DraggableRow, useDragState } from "./draggable-row";

export type SortableListProps<T> = {
  items: readonly T[];
  keyOf: (item: T) => string;
  handleLabel: (item: T, index: number) => string;
  onMove: (from: number, to: number) => void;
  // The space between rows; 0 for rows that share one group.
  gap?: number;
  renderItem: (item: T, index: number, handle: ReactNode) => ReactNode;
};

// WHY: a screen reader cannot drag, so each handle also moves its row up or down as an accessibility action.
export function SortableList<T>({ items, keyOf, handleLabel, onMove, gap = 12, renderItem }: SortableListProps<T>) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const drag = useDragState(items.map(keyOf));

  return (
    <View style={{ gap }}>
      {items.map((item, index) => {
        const actions: AccessibilityActionInfo[] = [];
        if (index > 0) actions.push({ name: "moveUp", label: _(msg`mobile.sortable.move-up`) });
        if (index < items.length - 1) actions.push({ name: "moveDown", label: _(msg`mobile.sortable.move-down`) });
        const handle = (
          <View
            accessible
            accessibilityLabel={handleLabel(item, index)}
            accessibilityHint={_(msg`mobile.sortable.hint`)}
            accessibilityActions={actions}
            onAccessibilityAction={({ nativeEvent }) => {
              if (nativeEvent.actionName === "moveUp") onMove(index, index - 1);
              if (nativeEvent.actionName === "moveDown") onMove(index, index + 1);
            }}
            style={styles.handle}
          >
            {Platform.OS === "ios" ? (
              <Host matchContents>
                <Icon name="line.3.horizontal" size={17} color={colors.muted} />
              </Host>
            ) : (
              <Text style={[styles.grip, { color: colors.muted }]}>≡</Text>
            )}
          </View>
        );
        return (
          <DraggableRow key={keyOf(item)} index={index} drag={drag} gap={gap} onDrop={onMove} handle={handle}>
            {(placed) => renderItem(item, index, placed)}
          </DraggableRow>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // WHY: the handle stays wide and tall enough to press and hold. It reaches into the padding of the row whose end it
  // sits at, so the row keeps the standard height and its glyph lines up with the row's other trailing items.
  handle: {
    width: 44,
    minHeight: 44,
    marginVertical: -6,
    marginRight: -12,
    alignItems: "center",
    justifyContent: "center",
  },
  grip: { fontSize: 24 },
});
