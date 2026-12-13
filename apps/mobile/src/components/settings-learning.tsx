import { AppError, formatAppError, resolvedLearningSettingsValidation, timeFieldFormatOptions } from "@koloda/app";
import type { ErrorCode, ResolvedLearningSettings, TypedAnswerDiffStyle } from "@koloda/app";
import { langAtom, queryKeys, timeFormatAtom, useWriteMutation } from "@koloda/core-react";
import { LEARNING_SYNC_GROUPS, UNLIMITED_OFF_VALUES } from "@koloda/settings-react/learning-settings";
import { useRefreshPristineFields } from "@koloda/ui/form-state";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { ScrollViewInstance, ViewInstance } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { AlgorithmMenuRow, TemplateMenuRow } from "./deck-choices";
import { FormHeaderActions } from "./form-header-actions";
import { MenuPicker } from "./menu-picker";
import { NumberField } from "./number-input";
import { SegmentedChoice } from "./segmented-choice";
import { SettingsControl, SettingsRow, SettingsSection, SettingsSwitchRow } from "./settings-section";

// WHY: errors group by the first segment of their path, so each shows under the section it names; "form" holds the
// ones the save itself returned.
type ErrorsBySection = Partial<
  Record<"form" | "defaults" | "dailyLimits" | "dayStartsAt" | "learnAheadLimit", string[]>
>;

// INVARIANT: in the order the sections show, top to bottom, so a failed save reveals the topmost error.
const ERROR_SECTIONS = ["form", "defaults", "dailyLimits", "dayStartsAt", "learnAheadLimit"] as const;

const REVEAL_MARGIN = 16;

const LIMIT_TYPES = ["untouched", "learn", "review"] as const;

function pad(value: number): string {
  return `${value}`.padStart(2, "0");
}

export type SettingsLearningProps = {
  data: ResolvedLearningSettings;
};

export function SettingsLearning({ data }: SettingsLearningProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const queryClient = useQueryClient();
  const { setSettingsMutation } = useMobileQueries();
  const { mutateAsync } = useWriteMutation(setSettingsMutation<"learning">(), ["settings.learning"]);
  const [errors, setErrors] = useState<ErrorsBySection>({});
  const messageOf = (code: string) => formatAppError(new AppError(code as ErrorCode), _).message;
  const scrollRef = useRef<ScrollViewInstance>(null);
  const contentRef = useRef<ViewInstance>(null);
  const viewportHeight = useRef(0);
  const errorRefs = useRef<Partial<Record<keyof ErrorsBySection, ViewInstance | null>>>({});

  // WHY: an error can render below the fold, where a failed save looked like Save doing nothing; scrolling just far
  // enough to show it keeps the fields above it in view.
  useEffect(() => {
    const section = ERROR_SECTIONS.find((key) => errors[key]?.length);
    const error = section && errorRefs.current[section];
    const content = contentRef.current;
    if (!error || !content) return;
    error.measureLayout(content, (_x, y, _width, height) => {
      scrollRef.current?.scrollTo({ y: Math.max(0, y + height + REVEAL_MARGIN - viewportHeight.current) });
    });
  }, [errors]);

  const form = useForm({
    defaultValues: data,
    onSubmit: async ({ formApi, value }) => {
      const parsed = resolvedLearningSettingsValidation.safeParse(value);
      if (!parsed.success) {
        const next: ErrorsBySection = {};
        for (const issue of parsed.error.issues) {
          const section = String(issue.path[0]) as keyof ErrorsBySection;
          next[section] = [...(next[section] ?? []), messageOf(issue.message)];
        }
        setErrors(next);
        return;
      }
      try {
        const returning = await mutateAsync({ name: "learning", content: value });
        queryClient.setQueryData(queryKeys.settings.detail("learning"), returning);
      } catch (error) {
        setErrors({ form: [formatAppError(error, _).message] });
        return;
      }
      setErrors({});
      // WHY: reset must receive the saved values; a bare reset() restores the values from before the save.
      formApi.reset(value);
    },
  });
  useRefreshPristineFields(form, data, LEARNING_SYNC_GROUPS);

  const errorText = (section: keyof ErrorsBySection) =>
    errors[section]?.length ? (
      <View
        ref={(view) => {
          errorRefs.current[section] = view;
        }}
      >
        {errors[section].map((message) => (
          <Text key={message} accessibilityRole="alert" style={{ color: colors.danger }}>
            {message}
          </Text>
        ))}
      </View>
    ) : null;
  const limitLabels = {
    untouched: _(msg`mobile.settings.learning.limits.untouched`),
    learn: _(msg`mobile.settings.learning.limits.learn`),
    review: _(msg`mobile.settings.learning.limits.review`),
  };
  const typedAnswerMatchRows = [
    { name: "matchCase", label: _(msg`mobile.settings.learning.typed-answer.match-case`) },
    { name: "matchAccents", label: _(msg`mobile.settings.learning.typed-answer.match-accents`) },
    { name: "matchPunctuation", label: _(msg`mobile.settings.learning.typed-answer.match-punctuation`) },
    { name: "matchInnerWhitespace", label: _(msg`mobile.settings.learning.typed-answer.match-inner-whitespace`) },
  ] as const;

  return (
    <View style={styles.screen}>
      <ScrollView
        ref={scrollRef}
        innerViewRef={contentRef}
        onLayout={(event) => {
          viewportHeight.current = event.nativeEvent.layout.height;
        }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {errorText("form")}
        <SettingsSection title={_(msg`mobile.settings.learning.defaults`)} footer={errorText("defaults")}>
          <form.Field name="defaults.algorithm">
            {(field) => <AlgorithmMenuRow value={field.state.value} onChange={field.handleChange} />}
          </form.Field>
          <form.Field name="defaults.template">
            {(field) => <TemplateMenuRow value={field.state.value} onChange={field.handleChange} />}
          </form.Field>
        </SettingsSection>
        <View style={styles.limits}>
          <form.Field name="dailyLimits.total">
            {(field) => (
              <CapSection
                title={_(msg`mobile.settings.learning.limits`)}
                label={_(msg`mobile.settings.learning.limits.total`)}
                unlimitedOffValue={UNLIMITED_OFF_VALUES.total}
                value={field.state.value}
                onChange={field.handleChange}
              />
            )}
          </form.Field>
          {LIMIT_TYPES.map((type) => {
            const label = limitLabels[type];
            return (
              <form.Field key={type} name={`dailyLimits.${type}.value`}>
                {(field) => (
                  <CapSection
                    label={label}
                    unlimitedOffValue={UNLIMITED_OFF_VALUES[type]}
                    value={field.state.value}
                    onChange={field.handleChange}
                  >
                    <form.Field name={`dailyLimits.${type}.counts`}>
                      {(countsField) => (
                        <SettingsSwitchRow
                          label={_(msg`mobile.settings.learning.limits.counts`)}
                          accessibilityLabel={_(msg`mobile.settings.learning.limits.counts-for ${label}`)}
                          value={countsField.state.value}
                          onChange={countsField.handleChange}
                        />
                      )}
                    </form.Field>
                  </CapSection>
                )}
              </form.Field>
            );
          })}
          {errorText("dailyLimits") && <View style={styles.footer}>{errorText("dailyLimits")}</View>}
        </View>
        <form.Field name="dayStartsAt">
          {(field) => (
            <DayStartInput value={field.state.value} onChange={field.handleChange} footer={errorText("dayStartsAt")} />
          )}
        </form.Field>
        <SettingsSection title={_(msg`mobile.settings.learning.learn-ahead`)} footer={errorText("learnAheadLimit")}>
          <form.Field name="learnAheadLimit[0]">
            {(field) => (
              <SettingsRow label={_(msg`mobile.settings.learning.learn-ahead.hours`)}>
                <NumberField
                  label={_(msg`mobile.settings.learning.learn-ahead.hours`)}
                  max={48}
                  value={field.state.value}
                  onChange={field.handleChange}
                  style={[styles.field, { backgroundColor: colors.background }]}
                />
              </SettingsRow>
            )}
          </form.Field>
          <form.Field name="learnAheadLimit[1]">
            {(field) => (
              <SettingsRow label={_(msg`mobile.settings.learning.learn-ahead.minutes`)}>
                <NumberField
                  label={_(msg`mobile.settings.learning.learn-ahead.minutes`)}
                  max={59}
                  value={field.state.value}
                  onChange={field.handleChange}
                  style={[styles.field, { backgroundColor: colors.background }]}
                />
              </SettingsRow>
            )}
          </form.Field>
        </SettingsSection>
        <form.Field name="typedAnswer.diff">
          {(field) => (
            <SettingsControl title={_(msg`mobile.settings.learning.typed-answer.diff`)}>
              <SegmentedChoice
                label={_(msg`mobile.settings.learning.typed-answer.diff`)}
                choices={[
                  { value: "off", label: _(msg`mobile.settings.learning.typed-answer.diff.off`) },
                  { value: "character", label: _(msg`mobile.settings.learning.typed-answer.diff.character`) },
                  { value: "word", label: _(msg`mobile.settings.learning.typed-answer.diff.word`) },
                ]}
                value={field.state.value}
                onChange={(value) => field.handleChange(value as TypedAnswerDiffStyle)}
              />
            </SettingsControl>
          )}
        </form.Field>
        <SettingsSection title={_(msg`mobile.settings.learning.typed-answer.mistakes`)}>
          {typedAnswerMatchRows.map(({ name, label }) => (
            <form.Field name={`typedAnswer.${name}`} key={name}>
              {(field) => <SettingsSwitchRow label={label} value={field.state.value} onChange={field.handleChange} />}
            </form.Field>
          ))}
        </SettingsSection>
      </ScrollView>
      <form.Subscribe selector={(state) => [state.isDirty, state.isSubmitting] as const}>
        {([isDirty, isSubmitting]) => (
          <FormHeaderActions
            saveLabel={_(msg`mobile.settings.learning.save`)}
            isDirty={isDirty}
            isSubmitting={isSubmitting}
            onSave={() => void form.handleSubmit()}
          />
        )}
      </form.Subscribe>
    </View>
  );
}

type CapSectionProps = {
  title?: string;
  label: string;
  unlimitedOffValue: number;
  value: number | null;
  onChange: (value: number | null) => void;
  children?: ReactNode;
};

function CapSection({ title, label, unlimitedOffValue, value, onChange, children }: CapSectionProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const lastNumber = useRef(value ?? unlimitedOffValue);
  if (typeof value === "number") lastNumber.current = value;
  const isUnlimited = value == null;

  return (
    <SettingsSection title={title}>
      <SettingsRow label={label}>
        <NumberField
          label={label}
          isEditable={!isUnlimited}
          value={lastNumber.current}
          onChange={onChange}
          style={[styles.field, { backgroundColor: colors.background }]}
        />
      </SettingsRow>
      <SettingsSwitchRow
        label={_(msg`mobile.settings.learning.limits.unlimited`)}
        accessibilityLabel={_(msg`mobile.settings.learning.limits.unlimited-for ${label}`)}
        value={isUnlimited}
        onChange={(isOn) => onChange(isOn ? null : lastNumber.current)}
      />
      {children}
    </SettingsSection>
  );
}

type DayStartInputProps = {
  value: string;
  footer?: ReactNode;
  onChange: (value: string) => void;
};

// INVARIANT: the clock follows the time format; Default takes the language's clock (INTERFACE-SETTINGS.md
// §Date and Time Format).
function DayStartInput({ value, footer, onChange }: DayStartInputProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const timeFormat = useAtomValue(timeFormatAtom);
  const locale = useAtomValue(langAtom);
  const is12Hour =
    (timeFieldFormatOptions(timeFormat).hourCycle ??
      (new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hour12 ? 12 : 24)) === 12;
  const [hours, minutes] = value.split(":").map(Number) as [number, number];
  const isPm = hours >= 12;
  const write = (nextHours: number, nextMinutes: number) => onChange(`${pad(nextHours)}:${pad(nextMinutes)}`);
  const fieldStyle = [styles.field, styles.timeField, { backgroundColor: colors.background }];

  return (
    <SettingsSection footer={footer}>
      <SettingsRow label={_(msg`mobile.settings.learning.day-starts-at`)}>
        <View style={styles.time}>
          <NumberField
            label={_(msg`mobile.settings.learning.day-starts-at.hour`)}
            max={is12Hour ? 12 : 23}
            value={is12Hour ? hours % 12 || 12 : hours}
            minDigits={is12Hour ? 1 : 2}
            onChange={(next) => write(is12Hour ? (next % 12) + (isPm ? 12 : 0) : next, minutes)}
            style={fieldStyle}
          />
          <Text style={[styles.timeSeparator, { color: colors.text }]}>:</Text>
          <NumberField
            label={_(msg`mobile.settings.learning.day-starts-at.minute`)}
            max={59}
            value={minutes}
            minDigits={2}
            onChange={(next) => write(hours, next)}
            style={fieldStyle}
          />
          {is12Hour && (
            <MenuPicker
              label={_(msg`mobile.settings.learning.day-starts-at.period`)}
              choices={[
                { value: "am", label: _(msg`mobile.settings.learning.day-starts-at.am`) },
                { value: "pm", label: _(msg`mobile.settings.learning.day-starts-at.pm`) },
              ]}
              value={isPm ? "pm" : "am"}
              onChange={(period) => write((hours % 12) + (period === "pm" ? 12 : 0), minutes)}
            />
          )}
        </View>
      </SettingsRow>
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 24 },
  limits: { gap: 12 },
  footer: { paddingHorizontal: 16 },
  field: { minWidth: 64, minHeight: 36, borderRadius: 8, paddingHorizontal: 10, fontSize: 17, textAlign: "right" },
  time: { flexDirection: "row", alignItems: "center", gap: 2 },
  timeField: { minWidth: 48, textAlign: "center" },
  timeSeparator: { fontSize: 17 },
});
