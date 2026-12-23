import type { QueryClient } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { createStore } from "jotai";
import { useLayoutEffect, useRef } from "react";
import { registerSettingsChangeHandler } from "./settings-change-notification";
import type { SavedSettingsValues } from "./settings-change-notification";

type ShowSavedSettings = (
  store: ReturnType<typeof createStore>,
  queryClient: QueryClient,
  values: SavedSettingsValues,
) => void;

/** Shows a settings change the assistant saved, or its Undo, in the open app through the function the host passes. */
export function useSettingsChangeHandler(showSavedSettings: ShowSavedSettings): void {
  const store = useStore();
  const queryClient = useQueryClient();
  // WHY: the handler stays registered across renders; the ref picks up a replaced QueryClient.
  const queryClientRef = useRef(queryClient);
  useLayoutEffect(() => {
    queryClientRef.current = queryClient;
  });

  useLayoutEffect(() => {
    return registerSettingsChangeHandler((values) => showSavedSettings(store, queryClientRef.current, values));
  }, [store, showSavedSettings]);
}
