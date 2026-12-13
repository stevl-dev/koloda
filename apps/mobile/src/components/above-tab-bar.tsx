import type { ReactNode } from "react";
import { Platform, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-screens/experimental";

type AboveTabBarProps = {
  children: ReactNode;
};

// WORKAROUND: on iOS a tab's screens extend under the tab bar, and the native tabs make only scroll views inset
// themselves, so a bar fixed below a scroll view (a form's Discard and Save) sat under the tab bar. The screen's safe
// area includes the tab bar, so padding the bar to it lifts it above. Pad only such bars: padding the whole screen
// stopped every scroll view in a hard edge at the tab bar's top. Android's native tabs already pad their content.
export function AboveTabBar({ children }: AboveTabBarProps) {
  if (Platform.OS !== "ios") return children;
  return (
    <SafeAreaView edges={{ bottom: true }} style={styles.bar}>
      {children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: { flex: 0 },
});
