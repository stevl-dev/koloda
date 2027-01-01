import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import { queriesAtom, useWriteMutation } from "@koloda/core-react";
import type { Card } from "@koloda/srs";
import {
  AnimatedNumber,
  Button,
  CalendarIcon,
  CloseIcon,
  DeleteIcon,
  Dialog,
  ErrorMessage,
  Fade,
  TagIcon,
  UndoIcon,
} from "@koloda/ui";
import { msg, plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useAtomValue } from "jotai";
import { AnimatePresence } from "motion/react";
import { useState } from "react";
import type { ReactNode } from "react";
import { SelectionTags } from "./cards-table-selection-tags";
import { SetDueDate } from "./set-due-date";
import { SuspendCards } from "./suspend-cards";

// WHY: the bar wraps, since its buttons need more room than the table has at the default window size.
const selectionBar = [
  "flex flex-row flex-wrap items-center justify-center gap-x-4 gap-y-2",
  "py-2 px-4 rounded-xl border-2 border-main bg-level-1",
].join(" ");

type CardsTableSelectionControlsProps = {
  selectedCards: Card[];
  onClearSelection: () => void;
};

export function CardsTableSelectionControls({ selectedCards, onClearSelection }: CardsTableSelectionControlsProps) {
  const { _ } = useLingui();
  const { deleteEntriesMutation, resetCardsProgressMutation } = useAtomValue(queriesAtom);
  const deletion = useWriteMutation(deleteEntriesMutation(), ["entries", "reviews"]);
  const reset = useWriteMutation(resetCardsProgressMutation(), ["cards", "reviews"]);
  const [openAction, setOpenAction] = useState<"delete" | "reset" | null>(null);

  const selectedCount = selectedCards.length;
  // INVARIANT: only graded cards reset or take a due date (CARDS.md §Resetting Progress, §Setting a Due Date); both
  // dialogs count those.
  const gradedIds = selectedCards.filter((card) => card.state > 0).map((card) => card.id);
  const gradedCount = gradedIds.length;

  const handleOpenChange = (action: "delete" | "reset") => (isOpen: boolean) => {
    setOpenAction(isOpen ? action : null);
    if (isOpen) (action === "delete" ? deletion : reset).reset();
  };

  const onSuccess = () => {
    setOpenAction(null);
    onClearSelection();
  };

  return (
    <Fade className="sticky bottom-16 wd:bottom-2 flex justify-center">
      <div className={selectionBar}>
        <div className="flex flex-row items-center gap-2">
          <AnimatedNumber value={selectedCount} />
          <span className="text-level-1">
            {_(msg`${plural(selectedCount, { other: "cards-table.selection.label" })}`)}
          </span>
        </div>
        <SelectionTags
          action="add"
          selectedCards={selectedCards}
          trigger={
            <>
              <TagIcon className="size-5 min-w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{_(msg`cards-table.selection.tags.add.trigger`)}</span>
            </>
          }
        />
        <SelectionTags
          action="remove"
          selectedCards={selectedCards}
          trigger={
            <>
              <TagIcon className="size-5 min-w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{_(msg`cards-table.selection.tags.remove.trigger`)}</span>
            </>
          }
        />
        <SetDueDate
          ids={gradedIds}
          message={_(msg`cards-table.selection.due-date.message ${gradedCount}`)}
          onSuccess={onClearSelection}
          trigger={
            <Button variants={{ style: "ghost" }} isDisabled={gradedCount === 0}>
              <CalendarIcon className="size-5 min-w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{_(msg`set-due-date.trigger`)}</span>
            </Button>
          }
        />
        <SuspendCards cards={selectedCards} style="ghost" />
        <SelectionConfirm
          trigger={
            <>
              <UndoIcon className="size-5 min-w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{_(msg`cards-table.selection.reset.trigger`)}</span>
            </>
          }
          isDisabled={gradedCount === 0}
          isOpen={openAction === "reset"}
          onOpenChange={handleOpenChange("reset")}
          error={reset.error && <ErrorMessage {...formatAppError(reset.error, _, ERROR_MESSAGES["db.update"])} />}
          message={_(msg`cards-table.selection.reset.message ${gradedCount}`)}
          confirmLabel={_(msg`cards-table.selection.reset.confirm`)}
          cancelLabel={_(msg`cards-table.selection.reset.cancel`)}
          onConfirm={() => reset.mutate({ ids: gradedIds }, { onSuccess })}
        />
        <SelectionConfirm
          trigger={
            <>
              <DeleteIcon className="size-5 min-w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{_(msg`cards-table.selection.delete.trigger`)}</span>
            </>
          }
          isOpen={openAction === "delete"}
          onOpenChange={handleOpenChange("delete")}
          error={deletion.error && <ErrorMessage {...formatAppError(deletion.error, _, ERROR_MESSAGES["db.delete"])} />}
          message={_(msg`cards.table.selection.delete-confirm`)}
          confirmLabel={_(msg`cards-table.selection.delete.confirm`)}
          cancelLabel={_(msg`cards-table.selection.delete.cancel`)}
          // INVARIANT: deleting a card deletes its entry, with every card of it (ENTRIES.md §Deleting Entries).
          onConfirm={() =>
            deletion.mutate({ ids: [...new Set(selectedCards.map((card) => card.entryId))] }, { onSuccess })
          }
        />
        <Button
          variants={{ style: "ghost", size: "icon" }}
          aria-label={_(msg`cards-table.selection.clear`)}
          onClick={onClearSelection}
        >
          <CloseIcon className="size-5 min-w-5" strokeWidth={1.75} aria-hidden="true" />
        </Button>
      </div>
    </Fade>
  );
}

type SelectionConfirmProps = {
  trigger: ReactNode;
  isDisabled?: boolean;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  error: ReactNode;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
};

function SelectionConfirm({
  trigger,
  isDisabled,
  isOpen,
  onOpenChange,
  error,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
}: SelectionConfirmProps) {
  return (
    <Dialog.Root isOpen={isOpen} onOpenChange={onOpenChange}>
      <Button variants={{ style: "ghost" }} isDisabled={isDisabled}>
        {trigger}
      </Button>
      <Dialog.Popover variants={{ class: "my-2" }} placement="top">
        <Dialog.Body>
          <Dialog.Content variants={{ class: "items-center gap-2" }}>
            <AnimatePresence>{error ? <Fade>{error}</Fade> : <Fade>{message}</Fade>}</AnimatePresence>
            <div className="flex flex-row items-center gap-4">
              <Button variants={{ style: "primary", size: "small" }} onClick={onConfirm} isDisabled={!!error}>
                {confirmLabel}
              </Button>
              <Button variants={{ style: "ghost", size: "small" }} slot="close" autoFocus>
                {cancelLabel}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Body>
      </Dialog.Popover>
    </Dialog.Root>
  );
}
