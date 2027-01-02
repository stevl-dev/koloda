import { formatAppError } from "@koloda/app";
import { msg } from "@lingui/core/macro";
import { i18n } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { I18nProvider, useLingui } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack, ThemeProvider } from "expo-router";
import type { Theme } from "expo-router";
import type { NativeStackNavigationOptions } from "expo-router/native-stack";
import { getFocusedRouteNameFromRoute } from "expo-router/react-navigation";
import { useState } from "react";
import { Platform, ScrollView, StatusBar, StyleSheet, Text } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AssistantHosts } from "../components/assistant-hosts";
import { Boot } from "../components/boot";
import { SheetHost } from "../components/sheet-host";
import { stackScreenOptions } from "../components/stack-screen-options";
import { useAppColors, useApplyColorScheme, useNavigationTheme } from "../colors";
import { activateLanguage, deviceLanguage, useCatalogFollowsLanguage } from "../i18n";
import type { KolodaFacade } from "../host/facade";
import { openFacade } from "../host/open-facade";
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

type OpenedDatabase = { facade: KolodaFacade } | { error: unknown };

function openDatabase(): OpenedDatabase {
  try {
    return { facade: openFacade() };
  } catch (error) {
    return { error };
  }
}

export default function RootLayout() {
  const theme = useNavigationTheme();
  useApplyColorScheme();
  useCatalogFollowsLanguage();
  const [database] = useState(openDatabase);

  return (
    <GestureHandlerRootView style={styles.root}>
      {/* WHY: on Android the color scheme override reaches the keyboard and alerts but not the status bar's icons,
      which stayed white on light screens; they follow the resolved scheme only through this. iOS ignores it; see
      `RootStack`. */}
      <StatusBar barStyle={theme.dark ? "light-content" : "dark-content"} />
      <I18nProvider i18n={i18n}>
        {"facade" in database ? (
          <OpenedApp facade={database.facade} theme={theme} />
        ) : (
          <DatabaseError error={database.error} />
        )}
      </I18nProvider>
    </GestureHandlerRootView>
  );
}

type OpenedAppProps = {
  facade: KolodaFacade;
  theme: Theme;
};

function OpenedApp({ facade, theme }: OpenedAppProps) {
  // WHY: the data is local, so no read or save may wait for a network, as in `AppProviders` (`@koloda/app-react`).
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { networkMode: "always" }, mutations: { networkMode: "always" } },
      }),
  );
  const [queries] = useState(() => createMobileQueries(facade));

  return (
    <QueryClientProvider client={queryClient}>
      <MobileQueriesContext.Provider value={queries}>
        <ThemeProvider value={theme}>
          <Boot facade={facade}>
            <AssistantHosts>
              <SheetHost>
                <RootStack isDark={theme.dark} />
              </SheetHost>
            </AssistantHosts>
          </Boot>
        </ThemeProvider>
      </MobileQueriesContext.Provider>
    </QueryClientProvider>
  );
}

type DatabaseErrorProps = {
  error: unknown;
};

// INVARIANT: a database that fails to open or migrate stops the app here, as desktop refuses to start (agents/DB.md).
// Nothing on this screen clears data: the file may hold changes no other device has.
function DatabaseError({ error }: DatabaseErrorProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { message, details } = formatAppError(error, _);

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.error}>
      <Text accessibilityRole="header" style={[styles.errorTitle, { color: colors.text }]}>
        {_(msg`mobile.boot.error`)}
      </Text>
      <Text selectable style={{ color: colors.muted }}>
        {details ?? message}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  error: { flexGrow: 1, justifyContent: "center", padding: 24, gap: 12 },
  errorTitle: { fontSize: 18, fontWeight: "600" },
});
