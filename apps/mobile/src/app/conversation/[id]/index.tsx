import { loadedConversationIdsAtom, turnConversationIdsAtom } from "@koloda/assistant-react/engine";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useAtomValue } from "jotai";
import { useCallback } from "react";
import { KeyboardAvoidingView, StyleSheet, View } from "react-native";
import { AssistantChat, NEW_CONVERSATION } from "../../../components/assistant-chat";
import { CloneConversation } from "../../../components/clone-conversation";
import { DeleteConversation } from "../../../components/delete-conversation";
import { useKeyboardOffset } from "../../../components/use-keyboard-offset";
import { useMobileQueries } from "../../../host/queries-context";

export default function ConversationRoute() {
  const { _ } = useLingui();
  const router = useRouter();
  const keyboardOffset = useKeyboardOffset();
  const { id } = useLocalSearchParams<{ id: string }>();
  const conversationId = id === NEW_CONVERSATION ? undefined : id;
  const { getConversationsQuery } = useMobileQueries();
  const listed = useQuery(getConversationsQuery()).data?.find((conversation) => conversation.id === conversationId);
  const loadedIds = useAtomValue(loadedConversationIdsAtom);
  const turnIds = useAtomValue(turnConversationIdsAtom);
  const leave = useCallback(() => router.back(), [router]);
  // WHY: the same screen takes the minted id, so the input keeps its focus and the keyboard stays up.
  const showMinted = useCallback((mintedId: string) => router.setParams({ id: mintedId }), [router]);
  const openAppLink = useCallback((href: Href) => router.push(href), [router]);

  return (
    // WHY: Android draws edge to edge, so the window does not resize for the keyboard; the screen pads itself.
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={keyboardOffset} style={styles.screen}>
      <Stack.Screen
        options={{
          title: conversationId ? (listed?.title ?? _(msg`mobile.assistant.untitled`)) : _(msg`mobile.assistant.new`),
          headerRight: conversationId
            ? () => (
                <View style={styles.headerActions}>
                  <CloneConversation
                    conversationId={conversationId}
                    // WHY: replace, so Back from the clone returns to the list, not to its source.
                    onCloned={(cloneId) => router.replace({ pathname: "/conversation/[id]", params: { id: cloneId } })}
                  />
                  <DeleteConversation
                    conversationId={conversationId}
                    // WHY: a conversation still restoring, or one that cannot be opened, has no live state; its saved
                    // row says whether a run was submitted, and Delete asks when that is not known yet either.
                    hasTurns={loadedIds.has(conversationId) ? turnIds.has(conversationId) : (listed?.hasTurns ?? true)}
                    onDeleted={leave}
                  />
                </View>
              )
            : undefined,
        }}
      />
      <AssistantChat
        conversationId={conversationId}
        onConversationIdChange={showMinted}
        onOpenAISettings={() => router.push("/settings/ai")}
        onOpenModelPicker={() => router.push({ pathname: "/conversation/[id]/model", params: { id } })}
        onOpenAppLink={openAppLink}
        onDeleted={leave}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerActions: { flexDirection: "row", gap: 20 },
});
