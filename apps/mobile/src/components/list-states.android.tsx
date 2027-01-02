import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { usePartColors } from "../part-colors";
import { Button } from "../parts/button";
import { Icon } from "../parts/icon";
import type { IconName } from "../parts/icon";
import { StateMessage } from "../parts/state-message";
import type { ListEmptyProps, ListFailedProps } from "./list-states";

// WHY: most reads end sooner, and bars that show for a moment only flicker.
const SKELETON_DELAY = 500;

const BAR_WIDTHS = ["40%", "56%", "32%", "48%", "37%"] as const;

export function ListLoading() {
  const { hairline, skeleton } = usePartColors();
  const [isLate, setIsLate] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsLate(true), SKELETON_DELAY);
    return () => clearTimeout(timer);
  }, []);

  if (!isLate) return null;
  return (
    <View testID="skeleton" importantForAccessibility="no-hide-descendants">
      {BAR_WIDTHS.map((width) => (
        <View key={width} style={[styles.row, { borderColor: hairline }]}>
          <View style={[styles.bar, { width, backgroundColor: skeleton }]} />
        </View>
      ))}
    </View>
  );
}

export function ListFailed({ message, onRetry }: ListFailedProps) {
  const { _ } = useLingui();

  return (
    <StateMessage icon="part_error" title={message} text={_(msg`mobile.list.failed-hint`)} isDanger>
      <Button label={_(msg`mobile.list.retry`)} kind="grey" size="small" onPress={onRetry} />
    </StateMessage>
  );
}

// WHY: not `StateMessage`, which scrolls; this one is drawn inside the list, which scrolls itself.
export function ListEmpty({ icon, message }: ListEmptyProps) {
  const { muted, text } = useAppColors();

  return (
    <View style={styles.empty}>
      <Icon name={icon as IconName} size={40} color={muted} />
      <Text style={[styles.emptyTitle, { color: text }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 64, justifyContent: "center", paddingHorizontal: 16, borderBottomWidth: 1 },
  bar: { height: 14, borderRadius: 7 },
  empty: { alignItems: "center", gap: 16, paddingHorizontal: 24, paddingVertical: 64 },
  emptyTitle: { fontSize: 18, lineHeight: 26, fontWeight: "700", textAlign: "center" },
});
