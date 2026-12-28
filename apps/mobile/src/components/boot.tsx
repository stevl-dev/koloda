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
import { startSync, syncStartQuery } from "../host/start-sync";
import { useFileSweep } from "../host/use-file-sweep";
import { clearSecretVault, registerSecretVault } from "../../modules/koloda-secrets";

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
      // INVARIANT: the vault is registered before the AI runtime is set and before sync starts: until then Rust fails
      // every secret read, AI keys included, and refuses to start sync.
      // WHY: a vault that cannot register leaves the app usable; sync and the AI screens report their own failure.
      try {
        registerSecretVault();
      } catch (error) {
        console.error("[secrets] the vault did not register", error);
      }
      await seedDB(facade, _, clearSecretVault);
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
    // INVARIANT: once per launch. Add, Replace, and an accepted restore invalidate every query, which `Infinity` does not
    // hold back; a second run would make a second AI runtime under a running assistant.
    staleTime: "static",
  });
  useFileSweep(isSuccess);
  // WHY: a sync that cannot start leaves the app usable; the Sync screen reports it.
  useQuery(syncStartQuery(() => startSync(facade, queryClient, _, appPreferences()), isSuccess));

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
