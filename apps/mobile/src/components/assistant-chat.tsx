import {
  conversationAttachmentUrl,
  getMessageFiles,
  getTextMessageContent,
  parseMentionText,
  replaceMentionsWithTitles,
} from "@koloda/ai";
import { formatGenerateError } from "@koloda/ai/app-error";
import { useAIChatValidation } from "@koloda/ai-react/profiles";
import type { AssistantRun } from "@koloda/assistant-react/engine";
import {
  assistantErroredRunAtom,
  assistantIsProcessingAtom,
  assistantMessagesAtom,
  assistantPromptAttachmentsAtom,
  assistantPromptInputAtom,
  assistantRevertStateAtom,
  assistantRunsAtom,
  closeConversationAtom,
  getAssistantTurnCopyText,
  getInputStates,
  getMessageRunId,
  getUserMessageTimestamp,
  saveStatusAtom,
  setAssistantPromptInputAtom,
  startParamlessConversationAtom,
  useAssistantProfileSelection,
  useAssistantSession,
  useBlockedFileReasons,
  useConversationFileAttach,
  useConversationPersistence,
  useMessageTimestampLabel,
} from "@koloda/assistant-react/engine";
import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import type { UIMessage } from "ai";
import * as Clipboard from "expo-clipboard";
import type { Href } from "expo-router";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect, useMemo } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { CardMarkdown } from "../cards/card-markdown";
import type { CardMarkdownProps } from "../cards/card-markdown";
import { useAppColors } from "../colors";
import { pickConversationFiles } from "../host/conversation-files";
import { appLinkHref } from "./app-links";
import { ConversationFileList, PromptAttachments } from "./conversation-files";
import { MentionList, useMentionables, useMentionPrompt } from "./prompt-mention-input";
import { ConversationRecovery } from "./conversation-recovery";
import { ProposedCards } from "./proposed-cards";
import { RunActivityList } from "./run-activity";

// INVARIANT: the conversation route's id while the chat has no conversation yet; the first prompt mints one.
export const NEW_CONVERSATION = "new";

export type AssistantChatProps = {
  conversationId: string | undefined;
  onConversationIdChange: (conversationId: string) => void;
  onOpenAISettings: () => void;
  onOpenModelPicker: () => void;
  onOpenAppLink: (href: Href) => void;
  onDeleted: () => void;
};

export function AssistantChat({
  conversationId,
  onConversationIdChange,
  onOpenAISettings,
  onOpenModelPicker,
  onOpenAppLink,
  onDeleted,
}: AssistantChatProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const messages = useAtomValue(assistantMessagesAtom);
  const runs = useAtomValue(assistantRunsAtom);
  const promptInput = useAtomValue(assistantPromptInputAtom);
  const promptAttachments = useAtomValue(assistantPromptAttachmentsAtom);
  const isProcessing = useAtomValue(assistantIsProcessingAtom);
  const erroredRun = useAtomValue(assistantErroredRunAtom);
  const revertState = useAtomValue(assistantRevertStateAtom);
  const saveStatus = useAtomValue(saveStatusAtom);
  const applyPromptInput = useSetAtom(setAssistantPromptInputAtom);
  const startNew = useSetAtom(startParamlessConversationAtom);
  const closeConversation = useSetAtom(closeConversationAtom);
  const selection = useAssistantProfileSelection();
  const { isRestoring, isDeleted, loadError, retryLoad, blockedRestore, handleDismissSave, retrySave } =
    useConversationPersistence({ conversationId });
  const { controller } = useAssistantSession({
    onStartNewConversation: startNew,
    profileId: selection.profileId,
    modelId: selection.modelId,
    modelName: selection.modelName,
    modelParameters: selection.modelParameters,
  });
  const profile = selection.profiles.find((candidate) => candidate.id === selection.profileId);
  const inputs = getInputStates(
    selection.modelId,
    selection.models.find((model) => model.id === selection.modelId),
    profile,
  );
  const fileAttach = useConversationFileAttach({ inputs, onConversationIdChange });
  const blockedReasons = useBlockedFileReasons(inputs);
  const { canSubmit, canCancel, showMissingSecretsWarning } = useAIChatValidation({
    profileId: selection.profileId,
    modelId: selection.modelId,
    prompt: promptInput.trim(),
    hasAttachments: promptAttachments.length > 0,
    areAttachmentsBlocked: blockedReasons.length > 0,
    isLoading: isProcessing,
    hasRequiredSecrets: selection.missingSecretFieldLabels.length === 0,
    isModelsLoading: selection.isModelsLoading,
    isModelsError: selection.isModelsError,
  });

  useEffect(() => {
    if (isDeleted) onDeleted();
  }, [isDeleted, onDeleted]);

  // WHY: the list does not show beside the chat, so leaving the chat closes the conversation;
  // a run that ends after that stays unread (ASSISTANT-CONVERSATION-LIST.md §Unread Status).
  useEffect(() => {
    if (!conversationId) return;
    return () => closeConversation(conversationId);
  }, [conversationId, closeConversation]);

  // WHY: the list is inverted, so the newest message sits at the bottom and stays above the input as it grows.
  const newestFirst = useMemo(() => [...messages].reverse(), [messages]);
  const tailMessageId = messages.at(-1)?.id;

  const resolveAppLink = (target: string) => {
    const href = appLinkHref(target);
    return href ? () => onOpenAppLink(href) : null;
  };

  const setPromptInput = (text: string) => {
    const mintedId = applyPromptInput(text);
    if (mintedId) onConversationIdChange(mintedId);
  };
  const mentionPrompt = useMentionPrompt({
    value: promptInput,
    onChange: setPromptInput,
    mentions: useMentionables(),
  });

  // WHY: revert and restore return the prompt text the input adopts; the controller does not own the input.
  const revert = (userMessageId: string) => {
    const text = controller.revert(userMessageId, promptInput);
    if (text != null) setPromptInput(text);
  };

  // WHY: a picker that fails to open attaches nothing; the attach button stays for another try.
  const attachFiles = () => {
    pickConversationFiles()
      .then(fileAttach.attach)
      .catch(() => {});
  };

  const restore = () => {
    const text = controller.restore();
    if (text != null) setPromptInput(text);
  };

  const generateError = formatGenerateError(erroredRun?.error, _);
  const saveError =
    saveStatus.conversationId === conversationId && !saveStatus.isDismissed && saveStatus.error
      ? formatAppError(saveStatus.error, _, ERROR_MESSAGES["db.update"])
      : null;
  const hasNoProfiles = !selection.areProfilesLoading && selection.profiles.length === 0;
  const missingFields = selection.missingSecretFieldLabels.join(", ");
  const profileTitle = profile && (profile.title || _(msg`mobile.settings.ai.untitled`));

  if (isRestoring) return <ActivityIndicator style={styles.message} color={colors.muted} />;
  if (loadError) {
    return (
      <View style={styles.panel}>
        <Text style={{ color: colors.danger }}>{_(msg`mobile.assistant.load-error`)}</Text>
        <TextButton label={_(msg`mobile.assistant.try-again`)} onPress={() => void retryLoad()} />
      </View>
    );
  }
  if (conversationId && blockedRestore) {
    return <ConversationRecovery conversationId={conversationId} blocked={blockedRestore} />;
  }

  return (
    <View style={styles.screen}>
      {hasNoProfiles && messages.length === 0 ? (
        <View style={[styles.panel, styles.grow]}>
          <Text style={{ color: colors.text }}>{_(msg`mobile.assistant.no-profiles`)}</Text>
          <TextButton label={_(msg`mobile.assistant.open-ai-settings`)} onPress={onOpenAISettings} />
        </View>
      ) : (
        <FlatList
          inverted
          style={styles.grow}
          contentContainerStyle={styles.messages}
          keyboardShouldPersistTaps="handled"
          data={newestFirst}
          keyExtractor={(message) => message.id}
          renderItem={({ item }) => {
            const runId = getMessageRunId(item);
            return (
              <ChatMessage
                message={item}
                run={runId ? runs[runId] : undefined}
                timestamp={item.role === "user" ? getUserMessageTimestamp(item, runs) : null}
                canRetry={item.id === tailMessageId && !isProcessing && blockedReasons.length === 0}
                onRetry={(id) => void controller.retry(id)}
                onRevert={revert}
                resolveAppLink={resolveAppLink}
              />
            );
          }}
        />
      )}
      {showMissingSecretsWarning && (
        <Text style={[styles.notice, { color: colors.danger }]}>
          {_(msg`mobile.assistant.missing-secrets ${missingFields}`)}
        </Text>
      )}
      {generateError && (
        <View style={styles.notice}>
          <Text accessibilityRole="alert" style={{ color: colors.danger }}>
            {generateError.message}
          </Text>
          <TextButton label={_(msg`mobile.assistant.dismiss`)} onPress={controller.dismissGenerate} />
        </View>
      )}
      {saveError && (
        <View style={styles.notice}>
          <Text accessibilityRole="alert" style={{ color: colors.danger }}>
            {saveError.message}
          </Text>
          <View style={styles.actions}>
            <TextButton label={_(msg`mobile.assistant.try-again`)} onPress={retrySave} />
            <TextButton label={_(msg`mobile.assistant.dismiss`)} onPress={handleDismissSave} />
          </View>
        </View>
      )}
      {revertState && (
        <View style={[styles.notice, styles.actions]}>
          <Text style={{ color: colors.muted }}>{_(msg`mobile.assistant.reverted`)}</Text>
          <TextButton label={_(msg`mobile.assistant.restore`)} onPress={restore} />
        </View>
      )}
      {!hasNoProfiles && (
        <Pressable accessibilityRole="button" onPress={onOpenModelPicker} style={styles.model}>
          <Text numberOfLines={1} style={{ color: colors.link }}>
            {profileTitle && selection.modelName
              ? `${profileTitle} · ${selection.modelName}`
              : _(msg`mobile.assistant.model.choose`)}
          </Text>
        </Pressable>
      )}
      <PromptAttachments feedback={fileAttach.feedback} blockedReasons={blockedReasons} />
      <MentionList matches={mentionPrompt.matches} onPick={mentionPrompt.pick} />
      <View style={[styles.composer, { borderColor: colors.border }]}>
        {inputs && (
          <TextButton
            label={_(msg`mobile.assistant.attach`)}
            isDisabled={fileAttach.isAttaching}
            onPress={attachFiles}
          />
        )}
        <TextInput
          accessibilityLabel={_(msg`mobile.assistant.prompt`)}
          placeholder={_(msg`mobile.assistant.prompt`)}
          placeholderTextColor={colors.muted}
          multiline
          {...mentionPrompt.inputProps}
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
        />
        {canCancel ? (
          <TextButton label={_(msg`mobile.assistant.stop`)} onPress={controller.cancel} />
        ) : (
          <TextButton
            label={_(msg`mobile.assistant.send`)}
            isDisabled={!canSubmit}
            onPress={() => void controller.submit(promptInput)}
          />
        )}
      </View>
    </View>
  );
}

type ChatMessageProps = {
  message: UIMessage;
  run: AssistantRun | undefined;
  timestamp: Date | null;
  canRetry: boolean;
  onRetry: (runId: string) => void;
  onRevert: (userMessageId: string) => void;
  resolveAppLink: CardMarkdownProps["resolveAppLink"];
};

function ChatMessage({ message, run, timestamp, canRetry, onRetry, onRevert, resolveAppLink }: ChatMessageProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const text = getTextMessageContent(message);

  if (message.role === "user") {
    const shownText = replaceMentionsWithTitles(text);
    const files = getMessageFiles(message).map(({ attachmentId, ...file }) => ({
      ...file,
      url: conversationAttachmentUrl(attachmentId),
    }));
    return (
      <View style={styles.userTurn}>
        <ConversationFileList files={files} />
        {shownText !== "" && (
          <View style={[styles.user, { backgroundColor: colors.codeBackground }]}>
            <Text style={[styles.userText, { color: colors.text }]}>
              {parseMentionText(text).map((part, index) =>
                part.type === "text" ? (
                  part.text
                ) : (
                  <Text key={index} style={{ color: colors.link }}>{`@${part.mention.title}`}</Text>
                ),
              )}
            </Text>
          </View>
        )}
        <View style={styles.actions}>
          {text !== "" && (
            <TextButton
              label={_(msg`mobile.assistant.copy`)}
              onPress={() => void Clipboard.setStringAsync(shownText)}
            />
          )}
          <TextButton label={_(msg`mobile.assistant.revert`)} onPress={() => onRevert(message.id)} />
          {timestamp && <MessageTime timestamp={timestamp} />}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.reply}>
      {run && <RunActivityList runId={run.id} activity={run.toolCalls} />}
      {/* INVARIANT: a mixed turn reads activity, cards, leftover text, then status (ASSISTANT-MESSAGES.md §Message Display). */}
      {run && <ProposedCards run={run} />}
      {text !== "" && <CardMarkdown text={text} resolveAppLink={resolveAppLink} shouldShowAttachments={false} />}
      {run && (
        <RunStatus
          run={run}
          hasText={text !== ""}
          copyText={getAssistantTurnCopyText(run, text)}
          canRetry={canRetry}
          onRetry={() => onRetry(run.id)}
        />
      )}
    </View>
  );
}

type MessageTimeProps = {
  timestamp: Date;
};

function MessageTime({ timestamp }: MessageTimeProps) {
  const colors = useAppColors();
  const label = useMessageTimestampLabel(timestamp);

  return <Text style={{ color: colors.muted }}>{label}</Text>;
}

type RunStatusProps = {
  run: AssistantRun;
  hasText: boolean;
  copyText: string;
  canRetry: boolean;
  onRetry: () => void;
};

function RunStatus({ run, hasText, copyText, canRetry, onRetry }: RunStatusProps) {
  const { _ } = useLingui();
  const colors = useAppColors();

  if (run.status === "streaming") {
    // WHY: a running tool or thinking row already shows the turn is under way (ASSISTANT-MESSAGES.md §Message States).
    const isActivityRunning = run.toolCalls.some((entry) => entry.status === "running");
    return hasText || isActivityRunning ? null : (
      <Text style={{ color: colors.muted }}>{_(msg`mobile.assistant.status.pending`)}</Text>
    );
  }
  const copy = copyText ? (
    <TextButton label={_(msg`mobile.assistant.copy`)} onPress={() => void Clipboard.setStringAsync(copyText)} />
  ) : null;
  if (run.status === "success") {
    const seconds = run.elapsedSeconds;
    return (
      <>
        <View style={styles.actions}>
          {seconds != null && (
            <Text style={{ color: colors.muted }}>{_(msg`mobile.assistant.status.success ${seconds}`)}</Text>
          )}
          {copy}
        </View>
        {run.stopNote === "step_budget" && (
          <Text style={{ color: colors.muted }}>{_(msg`mobile.assistant.status.step-budget`)}</Text>
        )}
      </>
    );
  }
  const labels = {
    canceled: _(msg`mobile.assistant.status.canceled`),
    interrupted: _(msg`mobile.assistant.status.interrupted`),
    failed: _(msg`mobile.assistant.status.failed`),
  };
  return (
    <View style={styles.actions}>
      <Text style={{ color: run.status === "failed" ? colors.danger : colors.muted }}>{labels[run.status]}</Text>
      {canRetry && <TextButton label={_(msg`mobile.assistant.retry`)} onPress={onRetry} />}
      {copy}
    </View>
  );
}

type TextButtonProps = {
  label: string;
  isDisabled?: boolean;
  onPress: () => void;
};

function TextButton({ label, isDisabled = false, onPress }: TextButtonProps) {
  const colors = useAppColors();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      hitSlop={8}
      onPress={onPress}
      style={styles.button}
    >
      <Text style={{ color: isDisabled ? colors.muted : colors.link }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  grow: { flex: 1 },
  message: { padding: 16 },
  panel: { padding: 16, gap: 12 },
  messages: { padding: 16, gap: 12 },
  userTurn: { alignSelf: "flex-end", alignItems: "flex-end", maxWidth: "85%", gap: 2 },
  user: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  userText: { fontSize: 16 },
  reply: { gap: 6 },
  notice: { paddingHorizontal: 16, paddingVertical: 8, gap: 4 },
  // WHY: the row stays tall enough to tap.
  model: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16 },
  actions: { flexDirection: "row", alignItems: "center", gap: 16 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 12,
    padding: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 160,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  // WHY: each button stays tall enough to tap.
  button: { minHeight: 44, justifyContent: "center" },
});
