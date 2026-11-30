import { registerSettingsChangeHandler } from "@koloda/assistant-react";
import { showSavedSettings } from "@koloda/settings-react";
import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import { useLayoutEffect, useRef } from "react";

export function useAssistantSettingsChanges(): void {
  const store = useStore();
  const queryClient = useQueryClient();
  // WHY: the handler stays registered across renders; the ref picks up a replaced QueryClient.
  const queryClientRef = useRef(queryClient);
  useLayoutEffect(() => {
    queryClientRef.current = queryClient;
  });

  useLayoutEffect(() => {
    return registerSettingsChangeHandler((values) => showSavedSettings(store, queryClientRef.current, values));
  }, [store]);
}
