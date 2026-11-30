import type { BlockedConversationRestore } from "@koloda/assistant-react/engine";
import { useResetBlockedConversation } from "@koloda/assistant-react/engine";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { ActionButton } from "./action-button";

export type ConversationRecoveryProps = {
  conversationId: string;
  blocked: BlockedConversationRestore;
};

// INVARIANT: the saved row changes only through Reset here or Delete in the header (ASSISTANT-CONVERSATIONS.md §Restore).
export function ConversationRecovery({ conversationId, blocked }: ConversationRecoveryProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const reset = useResetBlockedConversation({ conversationId });

  const confirmReset = () => {
    Alert.alert(
      _(msg`mobile.assistant.recovery.reset.title`),
      _(msg`mobile.assistant.recovery.reset.message`),
      [
        { text: _(msg`mobile.assistant.recovery.reset.cancel`), style: "cancel" },
        {
          text: _(msg`mobile.assistant.recovery.reset.confirm`),
          style: "destructive",
          onPress: () => reset.mutate(),
        },
      ],
      { cancelable: true },
    );
  };

  return (
    <View style={styles.panel}>
      <Text style={[styles.title, { color: colors.text }]}>{_(msg`mobile.assistant.recovery.title`)}</Text>
      <Text style={{ color: colors.text }}>
        {blocked.status === "unsupportedVersion" ? (
          <UnsupportedVersion found={blocked.found} supported={blocked.supported} />
        ) : (
          _(msg`mobile.assistant.recovery.corrupt`)
        )}
      </Text>
      <View style={styles.actions}>
        <ActionButton
          label={_(msg`mobile.assistant.recovery.reset`)}
          isDisabled={reset.isPending}
          isDanger
          onPress={confirmReset}
        />
      </View>
      {reset.error && (
        <Text accessibilityRole="alert" style={{ color: colors.danger }}>
          {_(msg`mobile.assistant.recovery.reset.error`)}
        </Text>
      )}
    </View>
  );
}

type UnsupportedVersionProps = {
  found: number;
  supported: number;
};

// WHY: Lingui names a placeholder only after a plain identifier; `blocked.found` would extract as a positional `{0}`.
function UnsupportedVersion({ found, supported }: UnsupportedVersionProps) {
  const { _ } = useLingui();

  return _(msg`mobile.assistant.recovery.unsupported ${found} ${supported}`);
}

const styles = StyleSheet.create({
  panel: { padding: 16, gap: 12 },
  title: { fontSize: 17, fontWeight: "600" },
  actions: { flexDirection: "row" },
});
