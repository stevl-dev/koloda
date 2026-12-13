import { msg } from "@lingui/core/macro";
import { i18n } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { I18nProvider, useLingui } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack, ThemeProvider } from "expo-router";
import type { NativeStackNavigationOptions } from "expo-router/native-stack";
import { getFocusedRouteNameFromRoute } from "expo-router/react-navigation";
import { useState } from "react";
import { Platform, StatusBar, StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AssistantHosts } from "../components/assistant-hosts";
import { Boot } from "../components/boot";
import { stackScreenOptions } from "../components/stack-screen-options";
import { useApplyColorScheme, useNavigationTheme } from "../colors";
import { activateLanguage, deviceLanguage, useCatalogFollowsLanguage } from "../i18n";
import { imageCacheDir, openFacade } from "../host/open-facade";
import { createMobileQueries } from "../host/queries";
import { MobileQueriesContext } from "../host/queries-context";

// WHY: until boot reads the saved language, the boot screen and the starter content use the device's.
activateLanguage(deviceLanguage());

// INVARIANT: keyed by the tab routes in `(tabs)/_layout.tsx`, with the labels its tab bar shows.
const TAB_TITLES: Record<string, MessageDescriptor> = {
  index: msg`mobile.tabs.lessons`,
  decks: msg`mobile.tabs.decks`,
  assistant: msg`mobile.tabs.assistant`,
  more: msg`mobile.tabs.more`,
  settings: msg`mobile.tabs.settings`,
};

type RootStackProps = {
  isDark: boolean;
};

function RootStack({ isDark }: RootStackProps) {
  const { _ } = useLingui();
  // WHY: iOS takes the status bar's style from the screens, not from `StatusBar`, and its default follows the system
  // scheme, so a dark scheme chosen in the app over a light system kept dark icons on dark screens. The tabs screen
  // sets it for every tab. Android keeps `StatusBar`, which these options would override.
  const screenOptions: NativeStackNavigationOptions =
    Platform.OS === "ios" ? { ...stackScreenOptions, statusBarStyle: isDark ? "light" : "dark" } : stackScreenOptions;

  return (
    <Stack screenOptions={screenOptions}>
      <Stack.Screen
        name="(tabs)"
        options={({ route }) => ({
          headerShown: false,
          // WHY: iOS labels the back button of a screen pushed over the tabs with this title, so it names the tab back
          // returns to; untitled, it showed the route name, "(tabs)". The tabs have no state until one is switched to,
          // and they open on `index`.
          title: _(TAB_TITLES[getFocusedRouteNameFromRoute(route) ?? "index"]),
        })}
      />
      <Stack.Screen name="lesson" options={{ title: _(msg`mobile.lesson.title`) }} />
    </Stack>
  );
}

export default function RootLayout() {
  const theme = useNavigationTheme();
  useApplyColorScheme();
  useCatalogFollowsLanguage();
  const [queryClient] = useState(() => new QueryClient());
  const [facade] = useState(openFacade);
  const [queries] = useState(() => createMobileQueries(facade, imageCacheDir()));

  return (
    <GestureHandlerRootView style={styles.root}>
      {/* WHY: on Android the color scheme override reaches the keyboard and alerts but not the status bar's icons,
      which stayed white on light screens; they follow the resolved scheme only through this. iOS ignores it; see
      `RootStack`. */}
      <StatusBar barStyle={theme.dark ? "light-content" : "dark-content"} />
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <MobileQueriesContext.Provider value={queries}>
            <ThemeProvider value={theme}>
              <Boot facade={facade}>
                <AssistantHosts>
                  <RootStack isDark={theme.dark} />
                </AssistantHosts>
              </Boot>
            </ThemeProvider>
          </MobileQueriesContext.Provider>
        </QueryClientProvider>
      </I18nProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
