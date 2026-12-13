import type { Template } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { RefreshControl, ScrollView, StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { SettingsLinkRow, SettingsSection } from "./settings-section";

export type TemplatesListProps = {
  onOpenTemplate: (templateId: Template["id"]) => void;
  onAdd: () => void;
};

export function TemplatesList({ onOpenTemplate, onAdd }: TemplatesListProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { getTemplatesQuery } = useMobileQueries();
  const { data, error, refetch, isRefetching } = useQuery(getTemplatesQuery());

  if (error) return <Text style={[styles.message, { color: colors.danger }]}>{_(msg`mobile.templates.error`)}</Text>;
  if (!data) return null;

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
  message: { padding: 16 },
  content: { padding: 16 },
});
