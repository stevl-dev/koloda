import { splitSettingsChangeField } from "@koloda/ai";
import type { SettingsChangeField } from "@koloda/ai";
import { queryKeys, refreshKinds } from "@koloda/core-react";
import type { QueryClient } from "@tanstack/react-query";
import type { createStore } from "jotai";
import { setInterfaceSettingAtoms } from "./interface-controls/interface-setting-atoms";

/** Shows a settings change the assistant saved in the open app, as the same change on a settings screen does. */
export function showSavedSettings(
  store: ReturnType<typeof createStore>,
  queryClient: QueryClient,
  // WHY: null when a change may have saved without a recorded result, so every row it can touch refreshes.
  values: Array<{ field: SettingsChangeField; value: unknown }> | null,
): void {
  const interfaceValues: Record<string, string> = {};
  let hasLearning = values === null;
  let hasInterface = values === null;
  for (const { field, value } of values ?? []) {
    const { row, path } = splitSettingsChangeField(field);
    if (row === "learning") hasLearning = true;
    if (row === "interface") {
      hasInterface = true;
      interfaceValues[path[0]] = value as string;
    }
  }
  if (hasLearning) refreshKinds(queryClient, ["settings.learning"]);
  if (hasInterface) {
    // INVARIANT: only the fields the change saved are applied. This device's language wins over the saved row
    // on load (`useGlobalSync`), so applying the whole row would switch a language the user did not ask about.
    setInterfaceSettingAtoms(store, interfaceValues);
    void queryClient.invalidateQueries({ queryKey: queryKeys.settings.detail("interface") });
  }
}
