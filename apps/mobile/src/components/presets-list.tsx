import type { Algorithm } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { useMobileQueries } from "../host/queries-context";
import { ListFailed, ListLoading } from "./list-states";
import { SettingsLinkRow, SettingsSection } from "./settings-section";

export type PresetsListProps = {
  onOpenPreset: (algorithmId: Algorithm["id"]) => void;
  onAdd: () => void;
};

export function PresetsList({ onOpenPreset, onAdd }: PresetsListProps) {
  const { _ } = useLingui();
  const { getAlgorithmsQuery } = useMobileQueries();
  const { data, error, refetch, isRefetching } = useQuery(getAlgorithmsQuery());

  if (error) return <ListFailed message={_(msg`mobile.presets.error`)} onRetry={() => void refetch()} />;
  if (!data) return <ListLoading />;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
    >
      <SettingsSection>
        {data.map((algorithm) => (
          <SettingsLinkRow key={algorithm.id} label={algorithm.title} onPress={() => onOpenPreset(algorithm.id)} />
        ))}
        <SettingsLinkRow label={_(msg`mobile.presets.new`)} isAction onPress={onAdd} />
      </SettingsSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16 },
});
