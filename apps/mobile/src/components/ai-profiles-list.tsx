import { AI_PROVIDER_LABELS } from "@koloda/ai";
import type { AIProfile } from "@koloda/ai";
import { isPlainHttpToPublicHost } from "@koloda/settings-react/ai-settings";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { ActionButton } from "./action-button";

export type AIProfilesListProps = {
  onOpenProfile: (profileId: AIProfile["id"]) => void;
  onAdd: () => void;
  onOpenAssistant: () => void;
};

export function AIProfilesList({ onOpenProfile, onAdd, onOpenAssistant }: AIProfilesListProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { getAIProfilesQuery } = useMobileQueries();
  const { data, error } = useQuery(getAIProfilesQuery());

  if (error) return <Text style={[styles.message, { color: colors.danger }]}>{_(msg`mobile.settings.ai.error`)}</Text>;
  if (!data) return null;

  return (
    <FlatList
      data={data}
      keyExtractor={(profile) => profile.id}
      ListHeaderComponent={
        <>
          <Pressable
            accessibilityRole="link"
            style={[styles.row, { borderColor: colors.border }]}
            onPress={onOpenAssistant}
          >
            <Text style={[styles.title, { color: colors.text }]}>{_(msg`mobile.settings.assistant`)}</Text>
            <Text style={{ color: colors.muted }}>{_(msg`mobile.settings.assistant.summary`)}</Text>
          </Pressable>
          <View style={styles.controls}>
            <ActionButton label={_(msg`mobile.settings.ai.add`)} onPress={onAdd} />
          </View>
        </>
      }
      ListEmptyComponent={
        <Text style={[styles.message, { color: colors.muted }]}>{_(msg`mobile.settings.ai.empty`)}</Text>
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="link"
          style={[styles.row, { borderColor: colors.border }]}
          onPress={() => onOpenProfile(item.id)}
        >
          <Text style={[styles.title, { color: item.title ? colors.text : colors.muted }]}>
            {item.title || _(msg`mobile.settings.ai.untitled`)}
          </Text>
          <Text style={{ color: colors.muted }}>{AI_PROVIDER_LABELS[item.secrets.provider]}</Text>
          {"baseUrl" in item.secrets && isPlainHttpToPublicHost(item.secrets.baseUrl) && (
            <Text style={{ color: colors.muted }}>{_(msg`mobile.settings.ai.plain-http.refused`)}</Text>
          )}
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  message: { padding: 16 },
  controls: { padding: 16 },
  row: {
    minHeight: 48,
    gap: 2,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 17 },
});
