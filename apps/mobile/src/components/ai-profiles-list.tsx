import { AI_PROVIDER_LABELS } from "@koloda/ai";
import type { AIProfile } from "@koloda/ai";
import { isPlainHttpToPublicHost } from "@koloda/settings-react/ai-settings";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { ScrollView, StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { ListFailed, ListLoading } from "./list-states";
import { SettingsLinkRow, SettingsSection } from "./settings-section";

export type AIProfilesListProps = {
  onOpenProfile: (profileId: AIProfile["id"]) => void;
  onAdd: () => void;
  onOpenAssistant: () => void;
};

export function AIProfilesList({ onOpenProfile, onAdd, onOpenAssistant }: AIProfilesListProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { getAIProfilesQuery } = useMobileQueries();
  const { data, error, refetch } = useQuery(getAIProfilesQuery());

  if (error) return <ListFailed message={_(msg`mobile.settings.ai.error`)} onRetry={() => void refetch()} />;
  if (!data) return <ListLoading />;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <SettingsSection>
        <SettingsLinkRow
          label={_(msg`mobile.settings.assistant`)}
          subtitle={_(msg`mobile.settings.assistant.summary`)}
          onPress={onOpenAssistant}
        />
      </SettingsSection>
      <SettingsSection
        title={_(msg`mobile.settings.ai.profiles`)}
        footer={
          data.length === 0 && (
            <Text style={[styles.footer, { color: colors.muted }]}>{_(msg`mobile.settings.ai.empty`)}</Text>
          )
        }
      >
        {data.map((profile) => (
          <SettingsLinkRow
            key={profile.id}
            label={profile.title || _(msg`mobile.settings.ai.untitled`)}
            isLabelMuted={!profile.title}
            subtitle={[
              AI_PROVIDER_LABELS[profile.secrets.provider],
              ...("baseUrl" in profile.secrets && isPlainHttpToPublicHost(profile.secrets.baseUrl)
                ? [_(msg`mobile.settings.ai.plain-http.refused`)]
                : []),
            ].join("\n")}
            onPress={() => onOpenProfile(profile.id)}
          />
        ))}
        <SettingsLinkRow label={_(msg`mobile.settings.ai.add`)} isAction onPress={onAdd} />
      </SettingsSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 24 },
  footer: { fontSize: 13 },
});
