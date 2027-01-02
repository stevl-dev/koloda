import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import type { ScrollViewProps } from "react-native";
import { useAppColors } from "../colors";
import { Icon } from "./icon";
import type { IconName } from "./icon";

export type StateMessageProps = {
  icon: IconName;
  title: string;
  text?: string;
  isDanger?: boolean;
  /** For content that loads again when it is pulled down. */
  refreshControl?: ScrollViewProps["refreshControl"];
  children?: ReactNode;
};

/** What a screen shows in place of its content when there is none. */
export function StateMessage({ icon, title, text, isDanger = false, refreshControl, children }: StateMessageProps) {
  const colors = useAppColors();

  return (
    // WHY: scrolls, since at the largest text size the words can be higher than the room for them.
    <ScrollView style={styles.fill} contentContainerStyle={styles.content} refreshControl={refreshControl}>
      <Icon name={icon} size={40} color={isDanger ? colors.danger : colors.muted} />
      <Text accessibilityRole={isDanger ? "alert" : undefined} style={[styles.title, { color: colors.text }]}>
        {title}
      </Text>
      {text && <Text style={[styles.text, { color: colors.muted }]}>{text}</Text>}
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 },
  title: { paddingTop: 8, fontSize: 18, lineHeight: 26, fontWeight: "700", textAlign: "center" },
  text: { paddingBottom: 8, fontSize: 16, lineHeight: 24, textAlign: "center" },
});
