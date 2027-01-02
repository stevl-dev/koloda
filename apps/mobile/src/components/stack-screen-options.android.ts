import type { NativeStackNavigationOptions } from "expo-router/native-stack";
import { createElement } from "react";
import { ScreenHeader } from "../parts/screen-header";

// WHY: a header the app draws has no system title, so its text carries the header role instead (`ScreenHeader`).
export const stackScreenOptions: NativeStackNavigationOptions = {
  header: ({ back, navigation, options, route }) =>
    createElement(ScreenHeader, {
      title: options.title ?? route.name,
      onBack: back ? () => navigation.goBack() : undefined,
      right: options.headerRight?.({ canGoBack: back !== undefined }),
      isScrolled: options.headerShadowVisible,
    }),
};
