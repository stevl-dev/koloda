import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppColors } from "../colors";
import { usePartColors } from "../part-colors";
import { Icon } from "./icon";
import { rememberPress } from "./opener";

export type ScreenHeaderProps = {
  title: string;
  /** Missing on the first screen of a tab, whose title is larger. */
  onBack?: () => void;
  right?: ReactNode;
  /** Whether content is scrolled under the header. */
  isScrolled?: boolean;
};

// INVARIANT: takes the status bar's inset itself, so a screen's content starts right under it.
export function ScreenHeader({ title, onBack, right, isScrolled = false }: ScreenHeaderProps) {
  const { _ } = useLingui();
  const { background, text } = useAppColors();
  const { hairline, popoverOn } = usePartColors();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.header,
        { paddingTop: insets.top, backgroundColor: background, borderColor: isScrolled ? hairline : background },
      ]}
    >
      <View style={[styles.row, onBack ? styles.inner : styles.tab]}>
        {onBack && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={_(msg`mobile.header.back`)}
            onPress={(event) => {
              rememberPress(event);
              onBack();
            }}
            style={({ pressed }) => [styles.back, pressed && { backgroundColor: popoverOn }]}
          >
            <Icon name="part_arrow_up" rotate="-90deg" color={text} />
          </Pressable>
        )}
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={[styles.title, onBack ? styles.innerTitle : styles.tabTitle, { color: text }]}
        >
          {title}
        </Text>
        {right}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { borderBottomWidth: 1 },
  row: { flexDirection: "row", alignItems: "center", minHeight: 60, paddingRight: 12, gap: 8 },
  tab: { paddingLeft: 16 },
  inner: { paddingLeft: 4 },
  back: { width: 48, height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  title: { flex: 1 },
  tabTitle: { fontSize: 28, lineHeight: 36, fontWeight: "700", letterSpacing: -0.7 },
  innerTitle: { fontSize: 20, lineHeight: 28, fontWeight: "600" },
});
