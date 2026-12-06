import { interfaceSettingsValidation } from "@koloda/app";
import { setAIProfileStateStorage } from "@koloda/assistant-react/engine";
import { aiRuntimeAtom, optimizerQueriesAtom } from "@koloda/core-react";
import { setInterfaceSettingAtoms } from "@koloda/settings-react/interface-settings";
import { useLingui } from "@lingui/react";
import { msg } from "@lingui/core/macro";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { ActivityIndicator, AppState, Text } from "react-native";
import { useAppColors } from "../colors";
import type { KolodaFacade } from "../host/facade";
import { provideSharedQueries, useMobileQueries } from "../host/queries-context";
import { activateLanguage } from "../i18n";
import { seedDB } from "../host/setup";
import { createMobileAIRuntime } from "../host/ai-runtime";
import { createOptimizerQueries } from "../host/optimizer";
import { watchNetwork } from "../host/image-downloads";
import { appPreferences } from "../host/preferences";
import { registerBackgroundSync } from "../host/background-sync";
import { startSync, SYNC_START_KEY } from "../host/start-sync";
import { useConversationFileSweep } from "../host/use-conversation-file-sweep";

export type BootProps = {
  facade: KolodaFacade;
  children: ReactNode;
};

export function Boot({ facade, children }: BootProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const queryClient = useQueryClient();
  const store = useStore();
  const queries = useMobileQueries();
  const { getSettingsQuery } = queries;
  const { isSuccess, error } = useQuery({
    queryKey: ["mobile-boot"],
    queryFn: async () => {
      await seedDB(facade, _);
      // INVARIANT: the saved interface settings apply before the first screen shows, so it opens in their colors and
      // language.
      const row = await queryClient.fetchQuery(getSettingsQuery("interface"));
      const settings = interfaceSettingsValidation.parse(row?.content ?? {});
      activateLanguage(settings.language);
      setInterfaceSettingAtoms(store, settings);
      store.set(aiRuntimeAtom, createMobileAIRuntime(facade));
      store.set(optimizerQueriesAtom, createOptimizerQueries(facade));
      provideSharedQueries(store, queries);
      setAIProfileStateStorage(appPreferences());
      return true;
    },
    staleTime: Infinity,
  });
  useConversationFileSweep(isSuccess);
  // WHY: a sync that cannot start leaves the app usable; the Sync screen reports it.
  useQuery({
    queryKey: SYNC_START_KEY,
    queryFn: () => startSync(facade, queryClient, _, appPreferences()),
    enabled: isSuccess,
    staleTime: Infinity,
    retry: false,
  });

  // WHY: a phone that refuses background work still syncs while the app is open.
  useEffect(() => {
    registerBackgroundSync().catch(() => {});
  }, []);

  useEffect(() => watchNetwork(facade, appPreferences()), [facade]);

  // WHY: in the background the OS freezes the runner; returning to the app syncs now.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") facade.syncNudge();
    });
    return () => subscription.remove();
  }, [facade]);

  if (error) return <Text style={{ color: colors.text }}>{_(msg`mobile.boot.error`)}</Text>;
  if (!isSuccess) return <ActivityIndicator color={colors.muted} />;
  return children;
}
