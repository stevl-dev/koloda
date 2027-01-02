import type { Template } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { useMobileQueries } from "../host/queries-context";
import { ListFailed, ListLoading } from "./list-states";
import { SettingsLinkRow, SettingsSection } from "./settings-section";

export type TemplatesListProps = {
  onOpenTemplate: (templateId: Template["id"]) => void;
  onAdd: () => void;
};

export function TemplatesList({ onOpenTemplate, onAdd }: TemplatesListProps) {
  const { _ } = useLingui();
  const { getTemplatesQuery } = useMobileQueries();
  const { data, error, refetch, isRefetching } = useQuery(getTemplatesQuery());

  if (error) return <ListFailed message={_(msg`mobile.templates.error`)} onRetry={() => void refetch()} />;
  if (!data) return <ListLoading />;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
    >
      <SettingsSection>
        {data.map((template) => (
          <SettingsLinkRow key={template.id} label={template.title} onPress={() => onOpenTemplate(template.id)} />
        ))}
        <SettingsLinkRow label={_(msg`mobile.templates.new`)} isAction onPress={onAdd} />
      </SettingsSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16 },
});
