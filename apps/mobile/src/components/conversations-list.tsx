import type { ConversationListItem } from "@koloda/app";
import {
  activeRunConversationIdsAtom,
  loadedConversationIdsAtom,
  unreadConversationIdsAtom,
  useConversationListAgeLabel,
} from "@koloda/assistant-react/engine";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { ActionButton } from "./action-button";
import { ListFailed, ListLoading } from "./list-states";

export type ConversationsListProps = {
  onOpen: (conversationId: string) => void;
  onNew: () => void;
};

export function ConversationsList({ onOpen, onNew }: ConversationsListProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { getConversationsQuery } = useMobileQueries();
  const { data, error, refetch, isRefetching } = useQuery(getConversationsQuery());
  const activeRunIds = useAtomValue(activeRunConversationIdsAtom);
  const unreadIds = useAtomValue(unreadConversationIdsAtom);
  const loadedIds = useAtomValue(loadedConversationIdsAtom);

  if (error) return <ListFailed message={_(msg`mobile.assistant.error`)} onRetry={() => void refetch()} />;
  if (!data) return <ListLoading />;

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
        <ConversationRow
          conversation={item}
          isWorking={activeRunIds.has(item.id)}
          // WHY: a conversation in the store has live state, which wins over its saved list row.
          isUnread={loadedIds.has(item.id) ? unreadIds.has(item.id) : item.isUnread}
          onOpen={onOpen}
        />
      )}
    />
  );
}

type ConversationRowProps = {
  conversation: ConversationListItem;
  isWorking: boolean;
  isUnread: boolean;
  onOpen: (conversationId: string) => void;
};

function ConversationRow({ conversation, isWorking, isUnread, onOpen }: ConversationRowProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const age = useConversationListAgeLabel(conversation.updatedAt ?? conversation.createdAt);

  return (
    <Pressable
      accessibilityRole="link"
      style={[styles.row, { borderColor: colors.border }]}
      onPress={() => onOpen(conversation.id)}
    >
      <View style={styles.indicator}>
        {/* WHY: the working dot is the more salient, so it wins when both are true; a run being watched is not unread. */}
        {isWorking ? (
          <View
            accessibilityRole="image"
            accessibilityLabel={_(msg`mobile.assistant.working`)}
            style={[styles.dot, { backgroundColor: colors.muted }]}
          />
        ) : isUnread ? (
          <View
            accessibilityRole="image"
            accessibilityLabel={_(msg`mobile.assistant.unread`)}
            style={[styles.dot, { backgroundColor: colors.link }]}
          />
        ) : null}
      </View>
      <Text numberOfLines={1} style={[styles.title, { color: conversation.hasTurns ? colors.text : colors.muted }]}>
        {conversation.title ?? _(msg`mobile.assistant.untitled`)}
      </Text>
      <Text style={{ color: colors.muted }}>{age}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  message: { padding: 16 },
  controls: { padding: 16 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  indicator: { width: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  title: { flex: 1, fontSize: 17 },
});
