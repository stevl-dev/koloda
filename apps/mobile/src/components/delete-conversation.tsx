import { useDeleteConversation } from "@koloda/assistant-react/engine";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Alert, Pressable, StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";

export type DeleteConversationProps = {
  conversationId: string;
  hasTurns: boolean;
  onDeleted: () => void;
};

export function DeleteConversation({ conversationId, hasTurns, onDeleted }: DeleteConversationProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const deletion = useDeleteConversation({
    id: conversationId,
    onSuccess: onDeleted,
    onError: () => Alert.alert(_(msg`mobile.assistant.delete.error`)),
  });

  // INVARIANT: a draft, which never had a run, goes without asking (ASSISTANT-CONVERSATION-LIST.md §Delete).
  const confirm = () => {
    if (!hasTurns) {
      deletion.deleteConversation();
      return;
    }
    Alert.alert(
      _(msg`mobile.assistant.delete.title`),
      _(msg`mobile.assistant.delete.message`),
      [
        { text: _(msg`mobile.assistant.delete.cancel`), style: "cancel" },
        { text: _(msg`mobile.assistant.delete.confirm`), style: "destructive", onPress: deletion.deleteConversation },
      ],
      { cancelable: true },
    );
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: deletion.isPending }}
      disabled={deletion.isPending}
      hitSlop={12}
      onPress={confirm}
    >
      <Text style={[styles.label, { color: colors.danger }]}>{_(msg`mobile.assistant.delete`)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 16 },
});
