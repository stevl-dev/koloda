import { assistantConversationCanCloneAtom, cloneConversationAtom } from "@koloda/assistant-react/engine";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useAtomValue, useSetAtom } from "jotai";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";

export type CloneConversationProps = {
  conversationId: string;
  onCloned: (cloneId: string) => void;
};

export function CloneConversation({ conversationId, onCloned }: CloneConversationProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const clone = useSetAtom(cloneConversationAtom);
  const canCloneAtom = useMemo(() => assistantConversationCanCloneAtom(conversationId), [conversationId]);
  const canClone = useAtomValue(canCloneAtom);

  const handlePress = () => {
    const cloneId = clone({ sourceId: conversationId });
    if (cloneId) onCloned(cloneId);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !canClone }}
      disabled={!canClone}
      hitSlop={12}
      onPress={handlePress}
    >
      <Text style={[styles.label, { color: canClone ? colors.link : colors.muted }]}>
        {_(msg`mobile.assistant.clone`)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 16 },
});
