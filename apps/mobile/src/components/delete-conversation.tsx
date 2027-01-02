import { useDeleteConversation } from "@koloda/assistant-react/engine";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Pressable, StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";
import { rememberPress } from "../parts/opener";
import { useNotice, useQuestion } from "./question";

export type DeleteConversationProps = {
  conversationId: string;
  hasTurns: boolean;
  onDeleted: () => void;
};

export function DeleteConversation({ conversationId, hasTurns, onDeleted }: DeleteConversationProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const ask = useQuestion();
  const tell = useNotice();
  const deletion = useDeleteConversation({
    id: conversationId,
    onSuccess: onDeleted,
    onError: () => tell(_(msg`mobile.assistant.delete.error`)),
  });

  // INVARIANT: a draft, which never had a run, goes without asking (ASSISTANT-CONVERSATION-LIST.md §Delete).
  const confirm = () => {
    if (!hasTurns) {
      deletion.deleteConversation();
      return;
    }
    ask({
      title: _(msg`mobile.assistant.delete.title`),
      message: _(msg`mobile.assistant.delete.message`),
      cancelLabel: _(msg`mobile.assistant.delete.cancel`),
      confirmLabel: _(msg`mobile.assistant.delete.confirm`),
      onConfirm: deletion.deleteConversation,
    });
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: deletion.isPending }}
      disabled={deletion.isPending}
      hitSlop={12}
      onPress={(event) => {
        // WHY: Android's sheet returns a screen reader to the control that asked; iPhone's alert does it by itself.
        rememberPress(event);
        confirm();
      }}
    >
      <Text style={[styles.label, { color: colors.danger }]}>{_(msg`mobile.assistant.delete`)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 16 },
});
