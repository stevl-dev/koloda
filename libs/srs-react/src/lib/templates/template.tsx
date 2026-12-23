import { toFormErrors } from "@koloda/app";
import { queriesAtom, queryKeys, useWriteMutation } from "@koloda/core-react";
import type { Template as TemplateType, UpdateTemplateValues } from "@koloda/srs";
import { updateTemplateSchema as schema } from "@koloda/srs";
import {
  FormLayout,
  formLayout,
  Label,
  LockIcon,
  NotFound,
  TextField,
  UnlockIcon,
  useAppForm,
  useRefreshPristineFields,
} from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { CloneTemplate } from "./clone-template";
import { DeleteTemplate } from "./delete-template";
import { TemplateFields } from "./template-fields";
import { TemplateLayouts } from "./template-layout";
import { TemplateNewCards } from "./template-new-cards";
import { TEMPLATE_SYNC_GROUPS } from "./template-rules";

type TemplateProps = { id: TemplateType["id"] };

export function Template({ id }: TemplateProps) {
  const queryClient = useQueryClient();
  const { _ } = useLingui();
  const { getTemplateQuery, updateTemplateMutation } = useAtomValue(queriesAtom);
  const { data, isSuccess } = useQuery(getTemplateQuery(id));
  // WHY: saving a locked template creates the cards its layouts now make (TEMPLATES.md §Locking).
  const { mutateAsync } = useWriteMutation(updateTemplateMutation(), ["templates", "cards"]);
  const form = useAppForm({
    defaultValues: data as UpdateTemplateValues,
    validators: { onSubmit: schema },
    onSubmit: async ({ formApi, value }) => {
      // WHY: await the save so the form stays submitting until it settles; canSubmit stays
      // false meanwhile, so a second press cannot save twice.
      let returning;
      try {
        returning = await mutateAsync({ id, values: schema.parse(value) });
      } catch (error) {
        formApi.setErrorMap({ onSubmit: toFormErrors(error) });
        return;
      }
      queryClient.setQueryData(queryKeys.templates.detail(id), returning);
      formApi.reset(returning);
    },
  });
  useRefreshPristineFields(form, data, TEMPLATE_SYNC_GROUPS);

  if (isSuccess && data === null) return <NotFound />;

  if (!data) return null;

  return (
    <form
      className={formLayout}
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        form.handleSubmit();
      }}
    >
      <FormLayout.Section>
        <form.Timestamps>
          <form.CreatedAt timestamp={data?.createdAt} />
          <form.UpdatedAt timestamp={data?.updatedAt} />
        </form.Timestamps>
      </FormLayout.Section>
      <form.Field name="title">
        {(field) => (
          <TextField variants={{ layout: "form" }} value={field.state.value} onChange={field.handleChange}>
            <Label variants={{ layout: "form" }}>{_(msg`template.inputs.title.label`)}</Label>
            <TextField.Input variants={{ layout: "form" }} />
          </TextField>
        )}
      </form.Field>
      <form.Field name="notes">
        {(field) => (
          <TextField variants={{ layout: "form" }} value={field.state.value ?? ""} onChange={field.handleChange}>
            <Label variants={{ layout: "form" }}>{_(msg`template.inputs.notes.label`)}</Label>
            <TextField.TextArea variants={{ layout: "form" }} canAutoResize rows={2} />
          </TextField>
        )}
      </form.Field>
      <FormLayout.Section>
        <FormLayout.Section.Term>{_(msg`template.status.title`)}</FormLayout.Section.Term>
        <FormLayout.Section.Content>
          <div className="flex flex-row gap-2 text-level-2 font-medium tracking-wide">
            {data?.isLocked ? (
              <LockIcon className="size-5 min-w-5" strokeWidth={2} />
            ) : (
              <UnlockIcon className="size-5 min-w-5" strokeWidth={2} />
            )}
            {data?.isLocked ? _(msg`template.status.locked`) : _(msg`template.status.unlocked`)}
          </div>
        </FormLayout.Section.Content>
      </FormLayout.Section>
      <FormLayout.Section>
        <FormLayout.Section.Term>{_(msg`template.fields.label`)}</FormLayout.Section.Term>
        <FormLayout.Section.Content variants={{ class: "w-full" }}>
          <TemplateFields form={form} isLocked={data?.isLocked || false} />
        </FormLayout.Section.Content>
      </FormLayout.Section>
      <FormLayout.Section>
        <FormLayout.Section.Term>{_(msg`template.layout.label`)}</FormLayout.Section.Term>
        <FormLayout.Section.Content variants={{ class: "w-full" }}>
          <TemplateLayouts
            form={form}
            isLocked={data.isLocked}
            storedLayoutIds={data.content.layouts.map((layout) => layout.id)}
          />
        </FormLayout.Section.Content>
      </FormLayout.Section>
      <FormLayout.Section term={_(msg`template.actions.label`)}>
        <div className="flex flex-row flex-wrap items-center gap-2">
          <CloneTemplate id={id} />
          <DeleteTemplate id={id} isLocked={data.isLocked} />
        </div>
      </FormLayout.Section>
      {data.isLocked && <TemplateNewCards form={form} id={id} />}
      <form.AppForm>
        <form.Controls />
      </form.AppForm>
    </form>
  );
}
