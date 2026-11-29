import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { ActionButton } from "./action-button";

export type ConversationsListProps = {
  onOpen: (conversationId: string) => void;
  onNew: () => void;
};

export function ConversationsList({ onOpen, onNew }: ConversationsListProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { getConversationsQuery } = useMobileQueries();
  const { data, error, refetch, isRefetching } = useQuery(getConversationsQuery());

  if (error) return <Text style={[styles.message, { color: colors.danger }]}>{_(msg`mobile.assistant.error`)}</Text>;
  if (!data) return null;

  return (
    <FlatList
      data={data}
      keyExtractor={(conversation) => conversation.id}
      refreshing={isRefetching}
      onRefresh={() => void refetch()}
      ListHeaderComponent={
        <View style={styles.controls}>
          <ActionButton label={_(msg`mobile.assistant.new`)} onPress={onNew} />
        </View>
      }
      ListEmptyComponent={
        <Text style={[styles.message, { color: colors.text }]}>{_(msg`mobile.assistant.empty`)}</Text>
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="link"
          style={[styles.row, { borderColor: colors.border }]}
          onPress={() => onOpen(item.id)}
        >
          <Text numberOfLines={1} style={[styles.title, { color: item.hasTurns ? colors.text : colors.muted }]}>
            {item.title ?? _(msg`mobile.assistant.untitled`)}
          </Text>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  message: { padding: 16 },
  controls: { padding: 16 },
  row: { minHeight: 48, paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 17 },
});
