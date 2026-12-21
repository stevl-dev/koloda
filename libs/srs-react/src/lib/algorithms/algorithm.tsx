import { toFormErrors } from "@koloda/app";
import { optimizerQueriesAtom, queriesAtom, queryKeys, useWriteMutation } from "@koloda/core-react";
import type { Algorithm as AlgorithmType, UpdateAlgorithmValues } from "@koloda/srs";
import { updateAlgorithmSchema as schema } from "@koloda/srs";
import { NotFound } from "@koloda/ui";
import {
  FormLayout,
  formLayout,
  Label,
  NumberField,
  Slider,
  Switch,
  TextField,
  useAppForm,
  useRefreshPristineFields,
  WHOLE_NUMBER_FORMAT,
} from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useState } from "react";
import { AlgorithmLearningSteps } from "./algorithm-learning-steps";
import { ALGORITHM_SYNC_GROUPS, isRescheduleOffered } from "./algorithm-rules";
import { CloneAlgorithm } from "./clone-algorithm";
import { DeleteAlgorithm } from "./delete-algorithm";
import { OptimizeAlgorithm } from "./optimize-algorithm";

type AlgorithmProps = { id: AlgorithmType["id"] };

export function Algorithm({ id }: AlgorithmProps) {
  const queryClient = useQueryClient();
  const { _ } = useLingui();
  const { getAlgorithmQuery, updateAlgorithmMutation } = useAtomValue(queriesAtom);
  const { data, isSuccess } = useQuery(getAlgorithmQuery(id));
  // WHY: on the native hosts a save of new weights recomputes card memory (ALGORITHMS.md §What it is).
  const { mutateAsync } = useWriteMutation(updateAlgorithmMutation(), ["algorithms", "cards"]);
  // INVARIANT: only the native hosts reschedule (docs/decisions/FSRS-OPTIMIZER.md); on the web the option never shows,
  // so the empty mutation never runs.
  const optimizer = useAtomValue(optimizerQueriesAtom);
  const reschedule = useWriteMutation(optimizer?.rescheduleAlgorithmCardsMutation() ?? {}, ["cards"]);
  const [isRescheduling, setIsRescheduling] = useState(true);
  const form = useAppForm({
    defaultValues: data as UpdateAlgorithmValues,
    validators: { onSubmit: schema },
    onSubmit: async ({ formApi, value }) => {
      // WHY: await the save so the form stays submitting until it settles; canSubmit stays
      // false meanwhile, so a second press cannot save twice.
      let returning;
      const isRescheduleRequested =
        optimizer !== null && isRescheduling && !!data && isRescheduleOffered(data.content, value.content);
      try {
        returning = await mutateAsync({ id, values: schema.parse(value) });
      } catch (error) {
        formApi.setErrorMap({ onSubmit: toFormErrors(error) });
        return;
      }
      queryClient.setQueryData(queryKeys.algorithms.detail(id), returning);
      formApi.reset(returning);
      setIsRescheduling(true);
      // WHY: after the save, so the reschedule reads the saved parameters. A failed reschedule keeps the save.
      if (isRescheduleRequested) {
        try {
          await reschedule.mutateAsync(id);
        } catch (error) {
          formApi.setErrorMap({ onSubmit: toFormErrors(error) });
        }
      }
    },
  });
  useRefreshPristineFields(form, data, ALGORITHM_SYNC_GROUPS);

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
            <Label variants={{ layout: "form" }}>{_(msg`algorithm.inputs.title.label`)}</Label>
            <TextField.Input variants={{ layout: "form" }} />
          </TextField>
        )}
      </form.Field>
      <form.Field name="notes">
        {(field) => (
          <TextField variants={{ layout: "form" }} value={field.state.value ?? ""} onChange={field.handleChange}>
            <Label variants={{ layout: "form" }}>{_(msg`algorithm.inputs.notes.label`)}</Label>
            <TextField.TextArea variants={{ layout: "form" }} canAutoResize rows={2} />
          </TextField>
        )}
      </form.Field>
      <form.Field name="content.retention">
        {(field) => (
          <Slider
            variants={{ layout: "form" }}
            minValue={70}
            maxValue={99}
            step={1}
            value={field.state.value}
            onChange={field.handleChange}
          >
            <Label variants={{ layout: "form" }}>{_(msg`algorithm.inputs.retention.label`)}</Label>
            <Slider.Container>
              <Slider.Track>
                <Slider.Thumb />
              </Slider.Track>
            </Slider.Container>
          </Slider>
        )}
      </form.Field>
      <FormLayout.Section>
        <FormLayout.Section.Term />
        <FormLayout.Section.Content>
          <form.Field name="content.isFuzzEnabled">
            {(field) => (
              <Switch isSelected={field.state.value} onChange={field.handleChange}>
                <Switch.Indicator />
                <Switch.Label>{_(msg`algorithm.inputs.is-fuzz-enabled.label`)}</Switch.Label>
              </Switch>
            )}
          </form.Field>
        </FormLayout.Section.Content>
      </FormLayout.Section>
      <form.Field name="content.weights">
        {(field) => (
          <TextField variants={{ layout: "form" }} value={field.state.value} onChange={field.handleChange}>
            <Label variants={{ layout: "form" }}>{_(msg`algorithm.inputs.weights.label`)}</Label>
            <TextField.TextArea
              variants={{ layout: "form", content: "number", class: "resize-none" }}
              canAutoResize
              rows={1}
            />
          </TextField>
        )}
      </form.Field>
      <FormLayout.Section term={_(msg`algorithm.inputs.learning-steps.label`)}>
        <AlgorithmLearningSteps type="learningSteps" form={form} />
      </FormLayout.Section>
      <FormLayout.Section term={_(msg`algorithm.inputs.relearning-steps.label`)}>
        <AlgorithmLearningSteps type="relearningSteps" form={form} />
      </FormLayout.Section>
      <form.Field name="content.maximumInterval">
        {(field) => (
          <NumberField
            variants={{ layout: "form" }}
            minValue={1}
            formatOptions={WHOLE_NUMBER_FORMAT}
            value={field.state.value}
            onChange={field.handleChange}
          >
            <Label variants={{ layout: "form" }}>{_(msg`algorithm.inputs.maximum-interval.label`)}</Label>
            <NumberField.Group />
          </NumberField>
        )}
      </form.Field>
      {optimizer && (
        <form.Subscribe selector={(state) => isRescheduleOffered(data.content, state.values.content)}>
          {(isOffered) =>
            isOffered && (
              <FormLayout.Section>
                <FormLayout.Section.Term />
                <FormLayout.Section.Content>
                  <Switch isSelected={isRescheduling} onChange={setIsRescheduling}>
                    <Switch.Indicator />
                    <Switch.Label>{_(msg`algorithm.reschedule.label`)}</Switch.Label>
                  </Switch>
                </FormLayout.Section.Content>
              </FormLayout.Section>
            )
          }
        </form.Subscribe>
      )}
      <FormLayout.Section term={_(msg`algorithm.actions.label`)}>
        <div className="flex flex-row flex-wrap items-center gap-2">
          <CloneAlgorithm id={id} />
          {/* WHY: optimization runs on the saved parameters, so unsaved edits disable it (ALGORITHMS.md). */}
          <form.Subscribe selector={(state) => state.isDirty}>
            {(isDirty) => (
              <OptimizeAlgorithm id={id} isDisabled={isDirty} onApplied={(algorithm) => form.reset(algorithm)} />
            )}
          </form.Subscribe>
          <DeleteAlgorithm id={id} />
        </div>
      </FormLayout.Section>
      <form.AppForm>
        <form.Controls />
      </form.AppForm>
    </form>
  );
}
