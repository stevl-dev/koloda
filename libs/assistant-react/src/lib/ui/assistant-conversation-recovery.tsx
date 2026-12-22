import { Button, Dialog, ErrorMessage, Fade } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { AnimatePresence } from "motion/react";
import { useState } from "react";
import type { BlockedConversationRestore } from "../state/conversation-store";
import { DeleteConversationConfirmContent } from "./delete-conversation-confirm-dialog";
import { useDeleteConversation } from "./use-delete-conversation";
import { useResetBlockedConversation } from "./use-reset-blocked-conversation";

export type AssistantConversationRecoveryProps = {
  conversationId: string;
  blocked: BlockedConversationRestore;
  /** Called after the blocked row is deleted so the route can navigate away. */
  onDeleted?: () => void;
};

/**
 * Recovery screen for a conversation whose persisted row cannot be restored
 * (unsupportedVersion / corrupt). The stored row is never touched here —
 * reset and delete are explicit user actions and the only ways the row can be
 * removed or replaced. Delete reuses the coordinated delete path
 * (`useDeleteConversation`); reset deletes the row directly (a blocked
 * row has no queued writes, so no tombstone is needed) and then creates a
 * fresh current-version conversation under the same id.
 */
export function AssistantConversationRecovery({
  conversationId,
  blocked,
  onDeleted,
}: AssistantConversationRecoveryProps) {
  const { _ } = useLingui();
  const [isResetOpen, setIsResetOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  // WHY: The coordinated delete tombstones the id so a late upsert cannot
  // resurrect the row, then clears the blocked entry (and the DB row). It is
  // the single removal path for abandoned blocked rows.
  const {
    deleteConversation,
    isPending: isDeleting,
    error: deleteError,
    reset: clearDeleteError,
  } = useDeleteConversation({
    id: conversationId,
    onSuccess: () => {
      setIsDeleteOpen(false);
      onDeleted?.();
    },
  });

  const {
    mutate: reset,
    isPending: isResetting,
    error: resetError,
    reset: clearResetError,
  } = useResetBlockedConversation({ conversationId, onSuccess: () => setIsResetOpen(false) });

  const handleResetOpenChange = (value: boolean) => {
    setIsResetOpen(value);
    if (value) clearResetError();
  };

  const handleDeleteOpenChange = (value: boolean) => {
    setIsDeleteOpen(value);
    if (value) clearDeleteError();
  };

  return (
    <div className="grow flex flex-col items-center justify-center gap-6 py-12 px-4">
      <div className="flex flex-col items-center gap-4 text-center max-w-md">
        <p className="text-xl/6 font-bold text-level-4">{_(msg`ai.conversation.recovery.title`)}</p>
        {/* WHY: Raw zod issue text is English-only diagnostics; keep it behind
            the details toggle so the recovery headline stays translated. */}
        {blocked.status === "unsupportedVersion" ? (
          <UnsupportedVersionMessage found={blocked.found} supported={blocked.supported} />
        ) : (
          <ErrorMessage
            message={_(msg`ai.conversation.recovery.corrupt`)}
            details={blocked.issues.map((issue) => `${issue.path}: ${issue.message}`).join("\n")}
          />
        )}
      </div>
      <div className="flex flex-row items-center gap-4">
        <Button
          variants={{ style: "primary" }}
          aria-label={_(msg`ai.conversation.recovery.reset.trigger`)}
          onPress={() => handleResetOpenChange(true)}
        >
          {_(msg`ai.conversation.recovery.reset.trigger`)}
        </Button>
        <Button
          variants={{ style: "ghost" }}
          aria-label={_(msg`ai.conversation.delete.trigger`)}
          onPress={() => handleDeleteOpenChange(true)}
        >
          {_(msg`ai.conversation.delete.trigger`)}
        </Button>
      </div>
      <Dialog.Root isOpen={isResetOpen} onOpenChange={handleResetOpenChange}>
        <Dialog.Popover placement="bottom">
          <Dialog.Body>
            <Dialog.Content variants={{ class: "items-center gap-4 max-w-[90vw] pt-4 pb-2" }}>
              <AnimatePresence mode="wait">
                {resetError ? (
                  <Fade key="error">{_(msg`ai.conversation.recovery.reset.failed`)}</Fade>
                ) : (
                  <Fade key="message">{_(msg`ai.conversation.recovery.reset.message`)}</Fade>
                )}
              </AnimatePresence>
              <div className="flex flex-row items-center gap-4">
                <Button
                  variants={{ style: "primary" }}
                  onPress={() => reset()}
                  isDisabled={!!resetError || isResetting}
                >
                  {_(msg`ai.conversation.recovery.reset.confirm`)}
                </Button>
                <Button variants={{ style: "ghost" }} slot="close" autoFocus>
                  {_(msg`ai.conversation.recovery.reset.cancel`)}
                </Button>
              </div>
            </Dialog.Content>
          </Dialog.Body>
        </Dialog.Popover>
      </Dialog.Root>
      <Dialog.Root isOpen={isDeleteOpen} onOpenChange={handleDeleteOpenChange}>
        <Dialog.Popover placement="bottom">
          <DeleteConversationConfirmContent onConfirm={deleteConversation} isPending={isDeleting} error={deleteError} />
        </Dialog.Popover>
      </Dialog.Root>
    </div>
  );
}

type UnsupportedVersionMessageProps = { found: number; supported: number };

// WHY: Lingui names a placeholder only after a plain identifier; `blocked.found` would extract as a positional `{0}`.
function UnsupportedVersionMessage({ found, supported }: UnsupportedVersionMessageProps) {
  const { _ } = useLingui();

  return <p className="text-level-2">{_(msg`ai.conversation.recovery.unsupported ${found} ${supported}`)}</p>;
}
