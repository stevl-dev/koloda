import { parseConversationAttachmentUrl } from "@koloda/ai";
import type { AttachFeedback } from "@koloda/assistant-react/engine";
import {
  assistantPromptAttachmentsAtom,
  getConversationFileKindOfMime,
  removeAssistantPromptAttachmentAtom,
} from "@koloda/assistant-react/engine";
import { AppError, formatAppError } from "@koloda/app";
import type { ErrorCode } from "@koloda/app";
import { bytesToBase64 } from "@koloda/native-host";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useAtomValue, useSetAtom } from "jotai";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";

type ConversationFileItem = { url: string; mediaType: string; filename?: string };

export type ConversationFileListProps = {
  files: readonly ConversationFileItem[];
  onRemove?: (url: string) => void;
};

// A message's or the prompt's files: each image as a thumbnail, each other file as a chip with its name
// (ASSISTANT-MESSAGES.md §Message Display).
export function ConversationFileList({ files, onRemove }: ConversationFileListProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  if (files.length === 0) return null;

  return (
    <View style={styles.list}>
      {files.map((file) => (
        <View key={file.url} style={styles.item}>
          {getConversationFileKindOfMime(file.mediaType) === "image" ? (
            <ConversationImage url={file.url} />
          ) : (
            <View style={[styles.chip, { borderColor: colors.border }]}>
              <Text numberOfLines={1} style={{ color: colors.text }}>
                {file.filename ?? _(msg`mobile.assistant.files.unnamed`)}
              </Text>
            </View>
          )}
          {onRemove && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={_(msg`mobile.assistant.files.remove`)}
              hitSlop={8}
              onPress={() => onRemove(file.url)}
              style={[styles.remove, { backgroundColor: colors.codeBackground }]}
            >
              <Text style={{ color: colors.text }}>✕</Text>
            </Pressable>
          )}
        </View>
      ))}
    </View>
  );
}

type ConversationImageProps = { url: string };

function ConversationImage({ url }: ConversationImageProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const id = parseConversationAttachmentUrl(url) ?? "";
  const { getConversationAttachmentQuery } = useMobileQueries();
  const { data } = useQuery({ ...getConversationAttachmentQuery(id), enabled: id !== "" });
  // WHY: an image can be megabytes; it is encoded once per read, not on every render.
  const source = useMemo(
    () => (data ? { uri: `data:${data.mime};base64,${bytesToBase64(data.bytes)}` } : null),
    [data],
  );

  return (
    <Image
      testID="conversation-image"
      source={source}
      accessibilityLabel={_(msg`mobile.assistant.files.image`)}
      contentFit="cover"
      style={[styles.thumbnail, { borderColor: colors.border }]}
    />
  );
}

export type PromptAttachmentsProps = { feedback: AttachFeedback; blockedReasons: MessageDescriptor[] };

// The prompt's files, why submit is blocked, and what the last attach refused.
export function PromptAttachments({ feedback, blockedReasons }: PromptAttachmentsProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const attachments = useAtomValue(assistantPromptAttachmentsAtom);
  const removeAttachment = useSetAtom(removeAssistantPromptAttachmentAtom);
  const messages = [
    ...blockedReasons.map((reason) => _(reason)),
    ...feedback.reasons.map((reason) => _(reason)),
    ...feedback.errors.map(
      (error) => formatAppError(new AppError(error.message as ErrorCode, error.details), _).message,
    ),
  ];
  if (attachments.length === 0 && messages.length === 0) return null;

  return (
    <View style={styles.prompt}>
      <ConversationFileList files={attachments} onRemove={removeAttachment} />
      {messages.map((message, index) => (
        <Text key={index} accessibilityRole="alert" style={{ color: colors.danger }}>
          {message}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  prompt: { paddingHorizontal: 16, paddingTop: 8, gap: 6 },
  list: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  item: { position: "relative" },
  thumbnail: { width: 64, height: 64, borderRadius: 8, borderWidth: 1 },
  chip: { height: 64, maxWidth: 192, justifyContent: "center", paddingHorizontal: 12, borderRadius: 8, borderWidth: 1 },
  // WHY: the button stays tall enough to tap through its hit slop, and sits inside the file's corner, since Android
  // takes no touch outside a view's parent.
  remove: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
