import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { ListRow } from "../parts/list-row";
import { useSyncIndicator } from "./use-sync-indicator";
import type { SyncIndicator } from "./use-sync-indicator";

export function SettingsList() {
  const { _ } = useLingui();
  const router = useRouter();
  const indicator = useSyncIndicator();
  const indicatorLabels: Record<SyncIndicator, string> = {
    syncing: _(msg`mobile.sync.indicator.syncing`),
    upToDate: _(msg`mobile.sync.indicator.up-to-date`),
    attention: _(msg`mobile.sync.indicator.attention`),
  };

  return (
    <ScrollView>
      <ListRow title={_(msg`mobile.settings.interface`)} onPress={() => router.push("/settings/interface")} />
      <ListRow title={_(msg`mobile.settings.learning`)} onPress={() => router.push("/settings/learning")} />
      <ListRow title={_(msg`mobile.settings.ai`)} onPress={() => router.push("/settings/ai")} />
      <ListRow
        title={_(msg`mobile.settings.sync`)}
        value={indicator ? indicatorLabels[indicator] : undefined}
        isValueDanger={indicator === "attention"}
        onPress={() => router.push("/settings/sync")}
      />
    </ScrollView>
  );
}
