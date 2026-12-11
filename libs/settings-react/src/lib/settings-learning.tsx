import { parseTime } from "@internationalized/date";
import { timeFieldFormatOptions, toFormErrors } from "@koloda/app";
import { resolvedLearningSettingsValidation } from "@koloda/app";
import type { ResolvedLearningSettings, TypedAnswerDiffStyle } from "@koloda/app";
import { queriesAtom, queryKeys, timeFormatAtom, useWriteMutation } from "@koloda/core-react";
import { AlgorithmPicker } from "@koloda/srs-react";
import { TemplatePicker } from "@koloda/srs-react";
import {
  formLayout,
  Label,
  NumberField,
  Switch,
  TimeField,
  ToggleGroup,
  useAppForm,
  useRefreshPristineFields,
} from "@koloda/ui";
import { WHOLE_NUMBER_FORMAT } from "@koloda/ui";
import { FormLayout } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useRef } from "react";
import { LEARNING_SYNC_GROUPS, UNLIMITED_OFF_VALUES } from "./learning-form";

export type SettingsLearningProps = { data: ResolvedLearningSettings };

export type DailyLimitCapFieldProps = {
  label: string;
  unlimitedLabel: string;
  unlimitedName: string;
  unlimitedOffValue: number;
  value: number | null;
  onChange: (value: number | null) => void;
};

export function DailyLimitCapField({
  label,
  unlimitedLabel,
  unlimitedName,
  unlimitedOffValue,
  value,
  onChange,
}: DailyLimitCapFieldProps) {
  const lastNumber = useRef(value ?? unlimitedOffValue);
  if (typeof value === "number") lastNumber.current = value;
  const isUnlimited = value == null;

  return (
    <div className="flex flex-row flex-wrap items-end gap-4">
      <NumberField
        minValue={0}
        formatOptions={WHOLE_NUMBER_FORMAT}
        isDisabled={isUnlimited}
        value={isUnlimited ? lastNumber.current : value}
        onChange={(next) => {
          // WHY: a cleared field commits `NaN`, and a cap has no error code to report it with.
          // Ignoring it keeps the last number: a controlled NumberField puts that value back in the input.
          if (Number.isNaN(next)) return;
          lastNumber.current = next;
          onChange(next);
        }}
      >
        <Label>{label}</Label>
        <NumberField.Group />
      </NumberField>
      <Switch
        aria-label={unlimitedName}
        isSelected={isUnlimited}
        onChange={(isSelected) => onChange(isSelected ? null : lastNumber.current)}
      >
        <Switch.Indicator />
        <Switch.Label>{unlimitedLabel}</Switch.Label>
      </Switch>
    </div>
  );
}

export function SettingsLearning({ data }: SettingsLearningProps) {
  const queryClient = useQueryClient();
  const { _ } = useLingui();
  const { setSettingsMutation } = useAtomValue(queriesAtom);
  const timeFormat = useAtomValue(timeFormatAtom);
  const timeFieldOptions = timeFieldFormatOptions(timeFormat);
  const { mutateAsync } = useWriteMutation(setSettingsMutation<"learning">(), ["settings.learning"]);

  const form = useAppForm({
    defaultValues: data,
    validators: { onSubmit: resolvedLearningSettingsValidation },
    onSubmit: async ({ formApi, value }) => {
      // WHY: await the save so the form stays submitting until it settles; canSubmit stays
      // false meanwhile, so a second press cannot save twice.
      let returning;
      try {
        returning = await mutateAsync({ name: "learning", content: value });
      } catch (error) {
        formApi.setErrorMap({ onSubmit: toFormErrors(error) });
        return;
      }
      queryClient.setQueryData(queryKeys.settings.detail("learning"), returning);
      // WHY: reset must receive the saved values; a bare reset() restores the values from before the save.
      formApi.reset(value);
    },
  });
  useRefreshPristineFields(form, data, LEARNING_SYNC_GROUPS);

  const unlimitedLabel = _(msg`settings.learning.limits.unlimited`);
  const dailyLimitTypeRows = [
    {
      type: "untouched",
      label: _(msg`settings.learning.limits.untouched`),
      unlimitedName: _(msg`settings.learning.limits.untouched.unlimited`),
      countsName: _(msg`settings.learning.limits.untouched.counts-towards-total`),
    },
    {
      type: "learn",
      label: _(msg`settings.learning.limits.learn`),
      unlimitedName: _(msg`settings.learning.limits.learn.unlimited`),
      countsName: _(msg`settings.learning.limits.learn.counts-towards-total`),
    },
    {
      type: "review",
      label: _(msg`settings.learning.limits.review`),
      unlimitedName: _(msg`settings.learning.limits.review.unlimited`),
      countsName: _(msg`settings.learning.limits.review.counts-towards-total`),
    },
  ] as const;
  const typedAnswerMatchRows = [
    { name: "matchCase", label: _(msg`settings.learning.typed-answer.match-case`) },
    { name: "matchAccents", label: _(msg`settings.learning.typed-answer.match-accents`) },
    { name: "matchPunctuation", label: _(msg`settings.learning.typed-answer.match-punctuation`) },
    { name: "matchInnerWhitespace", label: _(msg`settings.learning.typed-answer.match-inner-whitespace`) },
  ] as const;

  return (
    <form
      className={formLayout}
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        form.handleSubmit();
      }}
    >
      <form.Field name="defaults.algorithm">
        {(field) => (
          <AlgorithmPicker
            variants={{ layout: "form" }}
            label={_(msg`settings.learning.defaults.algorithm`)}
            value={field.state.value}
            onChange={field.handleChange}
          />
        )}
      </form.Field>
      <form.Field name="defaults.template">
        {(field) => (
          <TemplatePicker
            variants={{ layout: "form" }}
            label={_(msg`settings.learning.defaults.template`)}
            value={field.state.value}
            onChange={field.handleChange}
          />
        )}
      </form.Field>
      <FormLayout.Section term={_(msg`settings.learning.limits`)}>
        <form.Field name="dailyLimits.total">
          {(field) => (
            <DailyLimitCapField
              label={_(msg`settings.learning.limits.total`)}
              unlimitedLabel={unlimitedLabel}
              unlimitedName={_(msg`settings.learning.limits.total.unlimited`)}
              unlimitedOffValue={UNLIMITED_OFF_VALUES.total}
              value={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        {dailyLimitTypeRows.map(({ type, label, unlimitedName, countsName }) => (
          <div className="flex flex-row flex-wrap items-end gap-4" key={type}>
            <form.Field name={`dailyLimits.${type}.value`}>
              {(field) => (
                <DailyLimitCapField
                  label={label}
                  unlimitedLabel={unlimitedLabel}
                  unlimitedName={unlimitedName}
                  unlimitedOffValue={UNLIMITED_OFF_VALUES[type]}
                  value={field.state.value}
                  onChange={field.handleChange}
                />
              )}
            </form.Field>
            <form.Field name={`dailyLimits.${type}.counts`}>
              {(field) => (
                <Switch aria-label={countsName} isSelected={field.state.value} onChange={field.handleChange}>
                  <Switch.Indicator />
                  <Switch.Label>{_(msg`settings.learning.limits.counts-towards-total`)}</Switch.Label>
                </Switch>
              )}
            </form.Field>
          </div>
        ))}
      </FormLayout.Section>
      <FormLayout.Section term={_(msg`settings.learning.learn-ahead-limit`)}>
        <div className="flex flex-row flex-wrap gap-4">
          <form.Field name="learnAheadLimit[0]">
            {(field) => (
              <NumberField
                variants={{ class: "flex-row items-center gap-2 max-w-32" }}
                aria-label={_(msg`settings.learning.learn-ahead-limit.hours.label`)}
                minValue={0}
                maxValue={48}
                formatOptions={WHOLE_NUMBER_FORMAT}
                value={field.state.value}
                onChange={field.handleChange}
              >
                <NumberField.Group />
                <span aria-hidden="true">{_(msg`settings.learning.learn-ahead-limit.hours.suffix`)}</span>
              </NumberField>
            )}
          </form.Field>
          <form.Field name="learnAheadLimit[1]">
            {(field) => (
              <NumberField
                variants={{ class: "flex-row items-center gap-2 max-w-32" }}
                aria-label={_(msg`settings.learning.learn-ahead-limit.minutes.label`)}
                minValue={0}
                maxValue={59}
                formatOptions={WHOLE_NUMBER_FORMAT}
                value={field.state.value}
                onChange={field.handleChange}
              >
                <NumberField.Group />
                <span aria-hidden="true">{_(msg`settings.learning.learn-ahead-limit.minutes.suffix`)}</span>
              </NumberField>
            )}
          </form.Field>
        </div>
      </FormLayout.Section>
      <form.Field name="dayStartsAt">
        {(field) => (
          <TimeField
            variants={{ layout: "form" }}
            label={_(msg`settings.learning.day-starts-at`)}
            hourCycle={timeFieldOptions.hourCycle}
            shouldForceLeadingZeros={timeFieldOptions.shouldForceLeadingZeros}
            value={field.state.value ? parseTime(field.state.value + ":00") : null}
            onChange={(value) => field.handleChange(value?.toString().slice(0, 5) ?? field.state.value)}
          >
            <TimeField.Input />
          </TimeField>
        )}
      </form.Field>
      <FormLayout.Section term={_(msg`settings.learning.typed-answer.diff`)}>
        <form.Field name="typedAnswer.diff">
          {(field) => (
            <ToggleGroup
              aria-label={_(msg`settings.learning.typed-answer.diff`)}
              disallowEmptySelection
              selectedKeys={[field.state.value]}
              onSelectionChange={([value]) => field.handleChange(value as TypedAnswerDiffStyle)}
            >
              <ToggleGroup.Item id="off">{_(msg`settings.learning.typed-answer.diff.off`)}</ToggleGroup.Item>
              <ToggleGroup.Item id="character">
                {_(msg`settings.learning.typed-answer.diff.character`)}
              </ToggleGroup.Item>
              <ToggleGroup.Item id="word">{_(msg`settings.learning.typed-answer.diff.word`)}</ToggleGroup.Item>
            </ToggleGroup>
          )}
        </form.Field>
      </FormLayout.Section>
      <FormLayout.Section term={_(msg`settings.learning.typed-answer.mistakes`)}>
        {typedAnswerMatchRows.map(({ name, label }) => (
          <form.Field name={`typedAnswer.${name}`} key={name}>
            {(field) => (
              <Switch isSelected={field.state.value} onChange={field.handleChange}>
                <Switch.Indicator />
                <Switch.Label>{label}</Switch.Label>
              </Switch>
            )}
          </form.Field>
        ))}
      </FormLayout.Section>
      <form.AppForm>
        <form.Controls />
      </form.AppForm>
    </form>
  );
}
