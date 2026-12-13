import type { ReactElement } from "react";
import { Platform } from "react-native";
import { SafeAreaView } from "react-native-screens/experimental";

type TabScreenLayoutProps = {
  children: ReactElement;
};

// WORKAROUND: on iOS a tab's screens extend under the tab bar, and the native tabs only make scroll views inset
// themselves, so a bar fixed below a scroll view (a form's Discard and Save) sat under the tab bar. The screen's safe
// area includes the tab bar, so padding to it keeps all of the content above. Android's native tabs already pad their
// content this way.
export function tabScreenLayout({ children }: TabScreenLayoutProps) {
  if (Platform.OS !== "ios") return children;
  return <SafeAreaView edges={{ bottom: true }}>{children}</SafeAreaView>;
}
