import { useAssistantEngineHost, useConversationSaveHost } from "@koloda/assistant-react/engine";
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
  return children;
}
