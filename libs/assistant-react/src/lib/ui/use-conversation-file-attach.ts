import { conversationAttachmentUrl, getMessageFiles } from "@koloda/ai";
import { toFormErrors } from "@koloda/app";
import type { FormError } from "@koloda/app";
import { queriesAtom } from "@koloda/core-react";
import type { AddAttachmentData } from "@koloda/srs";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useMemo, useRef, useState } from "react";
import { addAssistantPromptAttachmentAtom } from "../state/conversation-actions";
import { getRefusedKinds } from "../state/conversation-file-rules";
import type { ConversationFileKind, InputState, InputStates } from "../state/conversation-file-rules";
import { assistantMessagesAtom, assistantPromptAttachmentsAtom } from "../state/conversation-selectors";
import { currentConversationIdAtom } from "../state/conversation-store";
import type { PromptAttachment } from "../state/conversation-types";

/** A file a host picked, pasted, or dropped, read the host's way. */
export type AttachableFile = {
  name: string;
  /** Typed by neither its type nor its name; one that is not an image is skipped without an error. */
  isUntyped: boolean;
  getKind: () => Promise<ConversationFileKind | null>;
  read: (kind: ConversationFileKind) => Promise<AddAttachmentData>;
};

const REFUSED_REASONS: Record<"image" | "pdf", Record<Exclude<InputState, "enabled">, MessageDescriptor>> = {
  image: { unsupported: msg`ai.chat.images.unsupported`, unknown: msg`ai.chat.images.unknown` },
  pdf: { unsupported: msg`ai.chat.pdf.unsupported`, unknown: msg`ai.chat.pdf.unknown` },
};

const BLOCKED_REASONS = { image: msg`ai.chat.images.blocked`, pdf: msg`ai.chat.pdf.blocked` };

export type AttachFeedback = { errors: FormError[]; reasons: MessageDescriptor[] };

const NO_FEEDBACK: AttachFeedback = { errors: [], reasons: [] };

// INVARIANT: feedback belongs to the draft it was shown for; another conversation shows none.
// A key, not an effect on the id: an attach that mints a conversation keeps its errors for the minted one.
type KeyedFeedback = AttachFeedback & { conversationId: string | null };

export type UseConversationFileAttachOptions = {
  inputs: InputStates;
  onConversationIdChange: (id: string) => void;
};

export function useConversationFileAttach({ inputs, onConversationIdChange }: UseConversationFileAttachOptions) {
  const conversationId = useAtomValue(currentConversationIdAtom);
  const addAttachment = useSetAtom(addAssistantPromptAttachmentAtom);
  const { addConversationAttachmentMutation } = useAtomValue(queriesAtom);
  const { mutateAsync } = useMutation(addConversationAttachmentMutation());
  const [keyedFeedback, setKeyedFeedback] = useState<KeyedFeedback>({ ...NO_FEEDBACK, conversationId: null });
  const [isAttaching, setIsAttaching] = useState(false);
  const isAttachingRef = useRef(false);
  const feedback = keyedFeedback.conversationId === conversationId ? keyedFeedback : NO_FEEDBACK;

  const attach = async (files: AttachableFile[]) => {
    if (files.length === 0 || inputs === null || isAttachingRef.current) return;
    isAttachingRef.current = true;
    setIsAttaching(true);
    setKeyedFeedback({ ...NO_FEEDBACK, conversationId });
    let mintedId: string | null = null;
    const errors: FormError[] = [];
    const reasons = new Set<MessageDescriptor>();
    try {
      for (const file of files) {
        const kind = await file.getKind();
        if (kind === null) {
          // WHY: as in the card editor, an untyped dropped file that is not an image is skipped without an error.
          if (!file.isUntyped) errors.push({ message: "validation.conversation-attachments.format" });
          continue;
        }
        if (kind !== "text" && inputs[kind] !== "enabled") {
          reasons.add(REFUSED_REASONS[kind][inputs[kind]]);
          continue;
        }
        try {
          const stored = await mutateAsync(await file.read(kind));
          // WHY: an image shows as its thumbnail, and a pasted one has a made-up name, so only other files keep one.
          const attachment: PromptAttachment = {
            url: conversationAttachmentUrl(stored.id),
            mediaType: stored.mime,
            ...(kind === "image" ? {} : { filename: file.name }),
          };
          // WHY: the first file may mint the conversation; the rest join that one.
          mintedId = addAttachment({ conversationId: conversationId ?? mintedId, attachment }) ?? mintedId;
        } catch (error) {
          errors.push(...Object.values(toFormErrors(error)).flat());
        }
      }
    } finally {
      isAttachingRef.current = false;
      setIsAttaching(false);
    }
    setKeyedFeedback({ errors, reasons: [...reasons], conversationId: conversationId ?? mintedId });
    if (mintedId) onConversationIdChange(mintedId);
  };

  return { attach, feedback, isAttaching };
}

/** Why submit is blocked: the kinds the prompt or the visible conversation holds that the model does not take. */
export function useBlockedFileReasons(inputs: InputStates): MessageDescriptor[] {
  const messages = useAtomValue(assistantMessagesAtom);
  const promptAttachments = useAtomValue(assistantPromptAttachmentsAtom);
  // WHY: every turn resends the whole history, so a file in any visible message needs a model that takes its kind.
  const sentMediaTypes = useMemo(
    () => [...messages.flatMap(getMessageFiles), ...promptAttachments].map(({ mediaType }) => mediaType),
    [messages, promptAttachments],
  );
  return getRefusedKinds(sentMediaTypes, inputs).map((kind) => BLOCKED_REASONS[kind]);
}
