import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import { queriesAtom, useWriteMutation } from "@koloda/core-react";
import type { Card } from "@koloda/srs";
import { libraryTags } from "@koloda/srs";
import { Button, Dialog, ErrorMessage } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useState } from "react";
import type { ReactNode } from "react";
import { CardTagsField } from "./card-tags-field";

type SelectionTagsProps = {
  action: "add" | "remove";
  selectedCards: Card[];
  trigger: ReactNode;
};

/**
 * Adds tags to, or removes them from, the entries of the selected cards (CARDS-TABLE.md §Selection), each entry once.
 * Removing a tag removes its children too (ENTRIES.md §Tags).
 */
export function SelectionTags({ action, selectedCards, trigger }: SelectionTagsProps) {
  const { _ } = useLingui();
  const { getTagsQuery, updateEntriesTagsMutation } = useAtomValue(queriesAtom);
  const { data: library = [] } = useQuery(getTagsQuery());
  const update = useWriteMutation(updateEntriesTagsMutation(), ["entries"]);
  const [isOpen, setIsOpen] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const isAdd = action === "add";
  // WHY: a removal can only take a tag some selected card carries, so only those are suggested.
  const suggestions = isAdd ? library : libraryTags(selectedCards.flatMap((card) => card.tags));

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    setTags([]);
    update.reset();
  };

  const apply = () => {
    if (tags.length === 0) return setIsOpen(false);
    const ids = [...new Set(selectedCards.map((card) => card.entryId))];
    update.mutate(
      { ids, add: isAdd ? tags : [], remove: isAdd ? [] : tags },
      { onSuccess: () => handleOpenChange(false) },
    );
  };

  return (
    <Dialog.Root isOpen={isOpen} onOpenChange={handleOpenChange}>
      <Button variants={{ style: "ghost" }}>{trigger}</Button>
      <Dialog.Popover variants={{ class: "my-2" }} placement="top">
        <Dialog.Body>
          <Dialog.Content variants={{ class: "gap-2 w-80" }}>
            <CardTagsField
              label={
                isAdd ? _(msg`cards-table.selection.tags.add.label`) : _(msg`cards-table.selection.tags.remove.label`)
              }
              value={tags}
              onChange={setTags}
              suggestions={suggestions}
            />
            {update.error && <ErrorMessage {...formatAppError(update.error, _, ERROR_MESSAGES["db.update"])} />}
            <div className="flex flex-row items-center justify-center gap-4">
              <Button
                variants={{ style: "primary", size: "small" }}
                onPress={apply}
                isPending={update.isPending}
                isDisabled={!!update.error}
              >
                {isAdd
                  ? _(msg`cards-table.selection.tags.add.confirm`)
                  : _(msg`cards-table.selection.tags.remove.confirm`)}
              </Button>
              <Button variants={{ style: "ghost", size: "small" }} slot="close">
                {_(msg`cards-table.selection.tags.cancel`)}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Body>
      </Dialog.Popover>
    </Dialog.Root>
  );
}
