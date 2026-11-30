import {
  registerSettingsChangeHandler,
  useAssistantEngineHost,
  useConversationSaveHost,
} from "@koloda/assistant-react/engine";
import { showSavedSettings } from "@koloda/settings-react/interface-settings";
import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { subscribeToBackground } from "../host/background-suspend";

export type AssistantHostsProps = {
  children: ReactNode;
};

const SIGNALS = { subscribeSuspend: subscribeToBackground };

// INVARIANT: mounted above every screen, so leaving the chat keeps its runs and saves going.
export function AssistantHosts({ children }: AssistantHostsProps) {
  useConversationSaveHost();
  useAssistantEngineHost(SIGNALS);
  useSavedSettingsShown();
  return children;
}

// INVARIANT: a settings change the assistant saved, or its Undo, shows at once in the open app, as the desktop shell's
// `useAssistantSettingsChanges` does (ASSISTANT-SETTINGS-CHANGES.md §Changing Settings).
function useSavedSettingsShown() {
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
