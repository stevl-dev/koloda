import type { ZodIssue } from "@koloda/app";
import { toFormErrors } from "@koloda/app";
import {
  queriesAtom,
  queryKeys,
  useNumberFormatter,
  useTimestampFormatter,
  useWriteMutation,
} from "@koloda/core-react";
import type { Card, Entry, UpdateEntryValues } from "@koloda/srs";
import { getEntryFieldsSchema, updateEntrySchema as schema } from "@koloda/srs";
import {
  Button,
  CalendarIcon,
  Dialog,
  FormLayout,
  Label,
  PreviewIcon,
  QueryState,
  TextField,
  useAppForm,
  useRefreshPristineFields,
} from "@koloda/ui";
import { msg, plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import { CardContentTextArea } from "./card-content-text-area";
import { CardPreview } from "./card-preview";
import { cardLayoutTitle, ENTRY_SYNC_GROUPS, hasNamedCards } from "./card-rules";
import { CardReviews } from "./card-reviews";
import { CardState } from "./card-state";
import { CardTagsField } from "./card-tags-field";
import { DeleteCard } from "./delete-card";
import { ResetCardProgress } from "./reset-card-progress";
import { SetDueDate } from "./set-due-date";
import { SuspendCards } from "./suspend-cards";

type CardDetailsProps = { card: Card };

export function CardDetails({ card }: CardDetailsProps) {
  const queryClient = useQueryClient();
  const { _ } = useLingui();
  const formatTimestamp = useTimestampFormatter();
  const formatNumber = useNumberFormatter();
  const { getTemplateQuery, getCardsQuery, getTagsQuery, updateEntryMutation } = useAtomValue(queriesAtom);
  const query = useQuery(getTemplateQuery(card.templateId));
  const template = query.data;
  const { data: libraryTags } = useQuery(getTagsQuery());
  const { mutateAsync } = useWriteMutation(updateEntryMutation(), ["entries"]);
  // WHY: an entry's cards all sit in its deck, so the deck's own list counts them, whichever list shows this card.
  const { data: deckCards } = useQuery(getCardsQuery({ deckId: card.deckId }));
  const entryCardCount = deckCards?.filter((item) => item.entryId === card.entryId).length ?? 0;
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const previewTriggerRef = useRef<HTMLButtonElement>(null);
  const wasGradedRef = useRef(!!card.state);

  useEffect(() => {
    // WORKAROUND: a reset makes the card New, which unmounts the reset button together with its confirmation while
    // the confirmation holds focus. react-aria then finds no node to restore focus to and leaves it on the body, out
    // of the dialog that holds these details, so Escape no longer closes it. Focus the neighboring Preview instead.
    if (wasGradedRef.current && !card.state && document.activeElement === document.body) {
      previewTriggerRef.current?.focus();
    }
    wasGradedRef.current = !!card.state;
  }, [card.state]);
  const form = useAppForm({
    defaultValues: card as UpdateEntryValues,
    validators: { onSubmit: template ? getEntryFieldsSchema(template.content.fields) : schema },
    onSubmit: async ({ formApi, value }) => {
      // WHY: await the save so the form stays submitting until it settles; canSubmit stays
      // false meanwhile, so a second press cannot save twice.
      let returning: Entry;
      try {
        returning = await mutateAsync({ id: card.entryId, values: { content: value.content, tags: value.tags } });
      } catch (error) {
        formApi.setErrorMap({ onSubmit: toFormErrors(error) });
        return;
      }
      // WHY: the editor reads its card from a deck's list, its own deck's or a parent's with subdecks; a card has no
      // detail entry. The saved entry goes into every card of it in every list before the reset, or the form takes
      // the list's old row as its defaults until the refetch lands.
      queryClient.setQueriesData<Card[]>({ queryKey: queryKeys.cards.all() }, (cards) =>
        Array.isArray(cards)
          ? cards.map((item) =>
              item.entryId === returning.id
                ? { ...item, content: returning.content, tags: returning.tags, updatedAt: returning.updatedAt }
                : item,
            )
          : cards,
      );
      // WHY: reset must receive the saved values; a bare reset() restores the values from before the save.
      formApi.reset({ content: returning.content, tags: returning.tags });
    },
  });
  useRefreshPristineFields(form, card, ENTRY_SYNC_GROUPS);

  return (
    <QueryState query={query}>
      {(data) => (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            form.handleSubmit();
          }}
        >
          <FormLayout.Section>
            <form.Timestamps>
              <form.CreatedAt timestamp={card.createdAt} />
              <form.UpdatedAt timestamp={card.updatedAt} />
            </form.Timestamps>
          </FormLayout.Section>
          {hasNamedCards(data) && (
            <FormLayout.Section term={_(msg`card.labels.layout`)}>
              <FormLayout.Section.Content>{cardLayoutTitle(card, data)}</FormLayout.Section.Content>
            </FormLayout.Section>
          )}
          {entryCardCount > 1 && (
            <p className="text-level-3">{_(msg`${plural(entryCardCount, { other: "card.edit.entry-cards" })}`)}</p>
          )}
          {data.content.fields.map(({ id, title, type }) => (
            <form.AppField name={`content.${id}.text`} key={id}>
              {(field) => (
                <field.TextField variants={{ layout: "form" }}>
                  <Label variants={{ layout: "form" }}>{title}</Label>
                  <TextField.Content>
                    <CardContentTextArea
                      fieldType={type}
                      variants={{ layout: "form", class: "resize-none" }}
                      canAutoResize
                      rows={1}
                      maxRows={10}
                    />
                    {!field.state.meta.isValid && <TextField.Errors errors={field.state.meta.errors as ZodIssue[]} />}
                  </TextField.Content>
                </field.TextField>
              )}
            </form.AppField>
          ))}
          <form.Field name="tags">
            {(field) => (
              <CardTagsField
                variants={{ layout: "form" }}
                value={field.state.value ?? []}
                onChange={field.handleChange}
                suggestions={libraryTags}
              />
            )}
          </form.Field>
          <FormLayout.Section term={_(msg`card.labels.state`)}>
            <FormLayout.Section.Content>
              <CardState card={card} />
            </FormLayout.Section.Content>
          </FormLayout.Section>
          {!!card.state && !!card.dueAt && (
            <FormLayout.Section term={_(msg`card.labels.due-at`)}>
              <FormLayout.Section.Content variants={{ class: "text-level-3" }}>
                {formatTimestamp(card.dueAt, "datetime")}
              </FormLayout.Section.Content>
            </FormLayout.Section>
          )}
          {!!card.state && (
            <FormLayout.Section term={_(msg`card.labels.stability`)}>
              <FormLayout.Section.Content variants={{ class: "numbers-text" }}>
                {formatNumber(card.stability, 2)}
              </FormLayout.Section.Content>
            </FormLayout.Section>
          )}
          {!!card.state && (
            <FormLayout.Section term={_(msg`card.labels.difficulty`)}>
              <FormLayout.Section.Content variants={{ class: "numbers-text" }}>
                {formatNumber(card.difficulty, 2)}
              </FormLayout.Section.Content>
            </FormLayout.Section>
          )}
          {!!card.state && (
            <FormLayout.Section term={_(msg`card.labels.lapses`)}>
              <FormLayout.Section.Content variants={{ class: "numbers-text" }}>
                {card.lapses}
              </FormLayout.Section.Content>
            </FormLayout.Section>
          )}
          {!!card.state && (
            <FormLayout.Section term={_(msg`card.labels.reviews`)}>
              <FormLayout.Section.Content>
                <CardReviews card={card} />
              </FormLayout.Section.Content>
            </FormLayout.Section>
          )}
          <FormLayout.Section term={_(msg`card.labels.actions`)}>
            <FormLayout.Section.Content>
              <div className="flex flex-row flex-wrap items-center gap-2">
                <Dialog.Root isOpen={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
                  <Button variants={{ style: "primary" }} ref={previewTriggerRef}>
                    <PreviewIcon className="size-4 min-w-4" strokeWidth={2} aria-hidden="true" />
                    {_(msg`preview-card.trigger`)}
                  </Button>
                  <CardPreview
                    isOpen={isPreviewOpen}
                    onOpenChange={setIsPreviewOpen}
                    card={card}
                    templateId={card.templateId}
                  />
                </Dialog.Root>
                {!!card.state && (
                  <SetDueDate
                    ids={[card.id]}
                    trigger={
                      <Button variants={{ style: "primary" }}>
                        <CalendarIcon className="size-4 min-w-4" strokeWidth={2} aria-hidden="true" />
                        {_(msg`set-due-date.trigger`)}
                      </Button>
                    }
                  />
                )}
                <SuspendCards cards={[card]} style="primary" />
                {!!card.state && <ResetCardProgress id={card.id} />}
                <DeleteCard entryId={card.entryId} />
              </div>
            </FormLayout.Section.Content>
          </FormLayout.Section>
          <form.AppForm>
            <form.Controls />
          </form.AppForm>
        </form>
      )}
    </QueryState>
  );
}
