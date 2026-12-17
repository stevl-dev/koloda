import type { ZodIssue } from "@koloda/app";
import { toFormErrors } from "@koloda/app";
import { useAppHotkey } from "@koloda/core-react";
import { useHotkeysSettings } from "@koloda/core-react";
import { queriesAtom, useWriteMutation } from "@koloda/core-react";
import type { Deck, InsertEntryData, Template } from "@koloda/srs";
import { getEntryFieldsSchema, insertEntrySchema as schema } from "@koloda/srs";
import { AddIcon, Button, Dialog, Label, QueryState, TextField, Tooltip, useAppForm } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useRef, useState } from "react";
import { CardContentTextArea } from "./card-content-text-area";
import { CardTagsField } from "./card-tags-field";

type AddCardProps = {
  deckId: Deck["id"];
  templateId: Template["id"];
};

export function AddCard({ deckId, templateId }: AddCardProps) {
  const { _ } = useLingui();
  const { ui } = useHotkeysSettings();
  const { getTemplateQuery, getTagsQuery, addEntryMutation } = useAtomValue(queriesAtom);
  const query = useQuery(getTemplateQuery(templateId));
  const template = query.data;
  const { data: libraryTags } = useQuery(getTagsQuery());
  const { mutateAsync, error, reset } = useWriteMutation(addEntryMutation(), ["entries"]);
  const content = useMemo(
    () => (template ? template.content.fields.reduce((acc, x) => ({ ...acc, [`${x.id}`]: { text: "" } }), {}) : {}),
    [template],
  );
  const firstFieldRef = useRef<HTMLTextAreaElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  // WHY: the dialog keeps the last added card's tags for the next one, as Anki does. They live here, not only in the
  // form: the form takes its defaults from each render, and an untouched form drops values its defaults lack.
  const [keptTags, setKeptTags] = useState<string[]>([]);

  useEffect(() => {
    if (isOpen) {
      requestAnimationFrame(() => {
        firstFieldRef.current?.focus();
      });
    }
  }, [isOpen]);

  const form = useAppForm({
    defaultValues: { content, deckId, templateId, tags: keptTags } as InsertEntryData,
    validators: { onSubmit: template ? schema.extend(getEntryFieldsSchema(template.content.fields).shape) : schema },
    onSubmit: async ({ formApi, value }) => {
      // WHY: await the add, not per-call `mutate` callbacks. Closing the dialog calls `reset()`,
      // which detaches the mutation observer, and TanStack then drops those callbacks.
      // Awaiting also keeps the form submitting, so Add cannot start a second add meanwhile.
      try {
        await mutateAsync(value);
      } catch {
        // WHY: the dialog renders the failure from the mutation's `error`.
        return;
      }
      const tags = value.tags ?? [];
      setKeptTags(tags);
      formApi.reset({ content, deckId, templateId, tags });
      firstFieldRef.current?.focus();
    },
  });

  useAppHotkey(
    ui.submit,
    () => {
      if (!isOpen) return;
      if (["TEXTAREA", "INPUT"].includes(document.activeElement?.tagName || "")) form.handleSubmit();
    },
    "",
    { ignoreInputs: false, conflictBehavior: "allow" },
  );

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    if (!open) {
      setKeptTags([]);
      form.reset({ content, deckId, templateId, tags: [] });
      reset();
    }
  };

  return (
    <Dialog.Root isOpen={isOpen} onOpenChange={handleOpenChange}>
      <Tooltip content={_(msg`add-cards.trigger`)}>
        <Button variants={{ style: "dashed", size: "icon" }} aria-label={_(msg`add-cards.trigger`)}>
          <AddIcon className="size-4 min-w-4" strokeWidth={3} aria-hidden="true" />
        </Button>
      </Tooltip>
      <Dialog.Overlay>
        <Dialog.Modal variants={{ size: "large" }}>
          <Dialog.Body>
            <Dialog.Header>
              <Dialog.Title>{_(msg`add-cards.title`)}</Dialog.Title>
              <div className="grow" />
              <Dialog.Close slot="close" />
            </Dialog.Header>
            <form
              className="grow flex flex-col"
              onSubmit={(e) => {
                e.preventDefault();
                e.stopPropagation();
                form.handleSubmit();
              }}
            >
              <Dialog.Content variants={{ class: "justify-center pb-6" }}>
                <QueryState query={query}>
                  {(data) => {
                    return data.content.fields.map(({ id, title, type }, i) => (
                      <form.AppField name={`content.${id}.text`} key={id}>
                        {(field) => (
                          <field.TextField>
                            <Label>{title}</Label>
                            <TextField.Content>
                              <CardContentTextArea
                                fieldType={type}
                                canAutoResize
                                rows={1}
                                maxRows={6}
                                ref={i === 0 ? firstFieldRef : undefined}
                              />
                              {!field.state.meta.isValid && (
                                <TextField.Errors errors={field.state.meta.errors as ZodIssue[]} />
                              )}
                            </TextField.Content>
                          </field.TextField>
                        )}
                      </form.AppField>
                    ));
                  }}
                </QueryState>
                <form.Field name="tags">
                  {(field) => (
                    <CardTagsField
                      value={field.state.value ?? []}
                      onChange={field.handleChange}
                      suggestions={libraryTags}
                    />
                  )}
                </form.Field>
              </Dialog.Content>
              <Dialog.Footer>
                {error && <form.Errors errors={toFormErrors(error)} />}
                <div className="grow" />
                <form.Subscribe selector={(state) => [state.isDirty, state.canSubmit]}>
                  {([isDirty, canSubmit]) => (
                    <Button variants={{ style: "primary" }} type="submit" isDisabled={!canSubmit || !isDirty}>
                      {_(msg`add-card.submit`)}
                    </Button>
                  )}
                </form.Subscribe>
              </Dialog.Footer>
            </form>
          </Dialog.Body>
        </Dialog.Modal>
      </Dialog.Overlay>
    </Dialog.Root>
  );
}
