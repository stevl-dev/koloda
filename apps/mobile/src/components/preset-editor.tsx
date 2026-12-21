import { AppError, formatAppError } from "@koloda/app";
import type { ErrorCode } from "@koloda/app";
import { optimizerQueriesAtom, useTimestampFormatter, useWriteMutation } from "@koloda/core-react";
import { DEFAULT_FSRS_ALGORITHM, LEARNING_STEPS_UNITS, updateAlgorithmSchema } from "@koloda/srs";
import type { Algorithm, UpdateAlgorithmValues } from "@koloda/srs";
import { ALGORITHM_SYNC_GROUPS, isRescheduleOffered } from "@koloda/srs-react/algorithms";
import { useRefreshPristineFields } from "@koloda/ui/form-state";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import { Host, Icon } from "@expo/ui";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { DeletePreset } from "./delete-preset";
import { FormHeaderActions } from "./form-header-actions";
import { MenuPicker } from "./menu-picker";
import { NumberField } from "./number-input";
import { SettingsLinkRow, SettingsRow, SettingsSection, SettingsSwitchRow } from "./settings-section";
import { useCloseAfterSave } from "./use-close-after-save";

type Part =
  | "title"
  | "notes"
  | "retention"
  | "weights"
  | "learningSteps"
  | "relearningSteps"
  | "maximumInterval"
  | "form";

// WHY: errors group by the part of the form they concern, so each shows under it; parameter errors group by their
// parameter, and "form" holds the ones the save itself returned.
type ErrorsByPart = Partial<Record<Part, string[]>>;

type StepUnit = (typeof LEARNING_STEPS_UNITS)[number]["id"];

export type PresetEditorProps = {
  algorithmId: Algorithm["id"];
  onClone: () => void;
  onOptimize: () => void;
  onDeleted: () => void;
};

export function PresetEditor({ algorithmId, onClone, onOptimize, onDeleted }: PresetEditorProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { getAlgorithmQuery } = useMobileQueries();
  const { data, error } = useQuery(getAlgorithmQuery(algorithmId));

  if (error) return <Text style={[styles.message, { color: colors.danger }]}>{_(msg`mobile.presets.error`)}</Text>;
  if (data === undefined) return null;
  if (data === null)
    return <Text style={[styles.message, { color: colors.text }]}>{_(msg`mobile.presets.missing`)}</Text>;
  return <PresetEditorForm algorithm={data} onClone={onClone} onOptimize={onOptimize} onDeleted={onDeleted} />;
}

type PresetEditorFormProps = {
  algorithm: Algorithm;
  onClone: () => void;
  onOptimize: () => void;
  onDeleted: () => void;
};

function PresetEditorForm({ algorithm, onClone, onOptimize, onDeleted }: PresetEditorFormProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const formatTimestamp = useTimestampFormatter();
  const insets = useSafeAreaInsets();
  const { updateAlgorithmMutation } = useMobileQueries();
  // WHY: a save of new weights recomputes card memory (ALGORITHMS.md §What it is).
  const { mutateAsync } = useWriteMutation(updateAlgorithmMutation(), ["algorithms", "cards"]);
  // INVARIANT: the phone always provides the optimizer, which reschedules; the empty mutation is only its type's
  // fallback and never runs.
  const optimizer = useAtomValue(optimizerQueriesAtom);
  const reschedule = useWriteMutation(optimizer?.rescheduleAlgorithmCardsMutation() ?? {}, ["cards"]);
  const [isRescheduling, setIsRescheduling] = useState(true);
  const [errors, setErrors] = useState<ErrorsByPart>({});
  // WHY: a delete leaves the screen while an edit may be unsaved; the leave guard is off for it.
  const { isClosing, closeAfterSave } = useCloseAfterSave(onDeleted);
  const messageOf = (code: string) => formatAppError(new AppError(code as ErrorCode), _).message;
  const values = useMemo<UpdateAlgorithmValues>(
    () => ({ title: algorithm.title, notes: algorithm.notes, content: algorithm.content }),
    [algorithm],
  );

  const form = useForm({
    defaultValues: values,
    onSubmit: async ({ formApi, value }) => {
      const parsed = updateAlgorithmSchema.safeParse(value);
      if (!parsed.success) {
        const next: ErrorsByPart = {};
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0] === "content" ? issue.path[1] : issue.path[0]) as Part;
          next[key] = [...new Set([...(next[key] ?? []), messageOf(issue.message)])];
        }
        setErrors(next);
        return;
      }
      const isRescheduleRequested =
        optimizer !== null && isRescheduling && isRescheduleOffered(algorithm.content, parsed.data.content);
      let saved: Algorithm;
      try {
        saved = await mutateAsync({ id: algorithm.id, values: parsed.data });
      } catch (error) {
        setErrors({ form: [formatAppError(error, _).message] });
        return;
      }
      setErrors({});
      // WHY: reset must receive the saved values; a bare reset() restores the values from before the save.
      formApi.reset({ title: saved.title, notes: saved.notes, content: saved.content });
      setIsRescheduling(true);
      // WHY: after the save, so the reschedule reads the saved parameters. A failed reschedule keeps the save.
      if (isRescheduleRequested) {
        try {
          await reschedule.mutateAsync(algorithm.id);
        } catch (error) {
          setErrors({ form: [formatAppError(error, _).message] });
        }
      }
    },
  });
  useRefreshPristineFields(form, values, ALGORITHM_SYNC_GROUPS);

  const errorFooter = (...keys: Part[]) => {
    const messages = keys.flatMap((key) => errors[key] ?? []);
    return (
      messages.length > 0 &&
      messages.map((message) => (
        <Text key={message} accessibilityRole="alert" style={[styles.footer, { color: colors.danger }]}>
          {message}
        </Text>
      ))
    );
  };
  const numberStyle = [styles.number, { backgroundColor: colors.background }];
  const units = LEARNING_STEPS_UNITS.map(({ id, long }) => ({ value: id, label: _(long) }));

  const steps = (type: "learningSteps" | "relearningSteps") => (
    <form.Field name={`content.${type}`} mode="array">
      {(stepsField) => (
        <SettingsSection
          title={
            type === "learningSteps" ? _(msg`mobile.presets.learning-steps`) : _(msg`mobile.presets.relearning-steps`)
          }
          footer={errorFooter(type)}
        >
          {stepsField.state.value.map((_step, i) => {
            const stepNumber = i + 1;
            return (
              <SettingsRow key={i}>
                <View style={styles.stepLead}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      type === "learningSteps"
                        ? _(msg`mobile.presets.learning-step.remove ${stepNumber}`)
                        : _(msg`mobile.presets.relearning-step.remove ${stepNumber}`)
                    }
                    hitSlop={8}
                    onPress={() => stepsField.removeValue(i)}
                  >
                    {Platform.OS === "ios" ? (
                      <Host matchContents>
                        <Icon name="minus.circle.fill" size={22} color={colors.danger} />
                      </Host>
                    ) : (
                      <Text style={[styles.label, { color: colors.danger }]}>−</Text>
                    )}
                  </Pressable>
                  <Text style={[styles.label, { color: colors.text }]}>
                    {_(msg`mobile.presets.step ${stepNumber}`)}
                  </Text>
                </View>
                <View style={styles.stepValue}>
                  <form.Field name={`content.${type}[${i}][0]`}>
                    {(field) => (
                      <NumberField
                        label={
                          type === "learningSteps"
                            ? _(msg`mobile.presets.learning-step.amount ${stepNumber}`)
                            : _(msg`mobile.presets.relearning-step.amount ${stepNumber}`)
                        }
                        value={field.state.value}
                        onChange={field.handleChange}
                        style={numberStyle}
                      />
                    )}
                  </form.Field>
                  <form.Field name={`content.${type}[${i}][1]`}>
                    {(field) => (
                      <MenuPicker
                        label={
                          type === "learningSteps"
                            ? _(msg`mobile.presets.learning-step.unit ${stepNumber}`)
                            : _(msg`mobile.presets.relearning-step.unit ${stepNumber}`)
                        }
                        choices={units}
                        value={field.state.value}
                        onChange={(unit) => field.handleChange(unit as StepUnit)}
                      />
                    )}
                  </form.Field>
                </View>
              </SettingsRow>
            );
          })}
          <SettingsLinkRow
            label={
              type === "learningSteps"
                ? _(msg`mobile.presets.learning-step.add`)
                : _(msg`mobile.presets.relearning-step.add`)
            }
            isAction
            // WHY: a new step copies the last one, or starts from the list's default first step (ALGORITHMS.md
            // §Parameters).
            onPress={() => stepsField.pushValue(stepsField.state.value.at(-1) ?? DEFAULT_FSRS_ALGORITHM[type][0])}
          />
        </SettingsSection>
      )}
    </form.Field>
  );

  return (
    <View style={styles.screen}>
      {/* WHY: the screen is outside the tabs, so nothing else keeps its last row clear of the rounded corners and the
      home indicator. */}
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 16 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
      >
        {errors.form?.map((message) => (
          <Text key={message} accessibilityRole="alert" style={{ color: colors.danger }}>
            {message}
          </Text>
        ))}
        <SettingsSection footer={errorFooter("title", "notes")}>
          <SettingsRow label={_(msg`mobile.presets.preset-title`)}>
            <form.Field name="title">
              {(field) => (
                <TextInput
                  accessibilityLabel={_(msg`mobile.presets.preset-title`)}
                  value={field.state.value}
                  onChangeText={field.handleChange}
                  style={[styles.lineInput, { color: colors.text }]}
                />
              )}
            </form.Field>
          </SettingsRow>
          <form.Field name="notes">
            {(field) => (
              <TextInput
                accessibilityLabel={_(msg`mobile.presets.notes`)}
                multiline
                placeholder={_(msg`mobile.presets.notes`)}
                placeholderTextColor={colors.muted}
                value={field.state.value ?? ""}
                onChangeText={field.handleChange}
                style={[styles.multiline, { color: colors.text }]}
              />
            )}
          </form.Field>
        </SettingsSection>
        <SettingsSection footer={errorFooter("retention", "maximumInterval")}>
          <SettingsRow label={_(msg`mobile.presets.retention`)}>
            <form.Field name="content.retention">
              {(field) => (
                <NumberField
                  label={_(msg`mobile.presets.retention`)}
                  max={99}
                  value={field.state.value}
                  onChange={field.handleChange}
                  style={numberStyle}
                />
              )}
            </form.Field>
          </SettingsRow>
          <SettingsRow label={_(msg`mobile.presets.maximum-interval`)}>
            <form.Field name="content.maximumInterval">
              {(field) => (
                <NumberField
                  label={_(msg`mobile.presets.maximum-interval`)}
                  value={field.state.value}
                  onChange={field.handleChange}
                  style={numberStyle}
                />
              )}
            </form.Field>
          </SettingsRow>
          <form.Field name="content.isFuzzEnabled">
            {(field) => (
              <SettingsSwitchRow
                label={_(msg`mobile.presets.fuzz`)}
                value={field.state.value}
                onChange={field.handleChange}
              />
            )}
          </form.Field>
        </SettingsSection>
        {steps("learningSteps")}
        {steps("relearningSteps")}
        <SettingsSection title={_(msg`mobile.presets.weights`)} footer={errorFooter("weights")}>
          <form.Field name="content.weights">
            {(field) => (
              <TextInput
                accessibilityLabel={_(msg`mobile.presets.weights`)}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                value={field.state.value}
                onChangeText={field.handleChange}
                style={[styles.multiline, styles.weights, { color: colors.text }]}
              />
            )}
          </form.Field>
          {/* INVARIANT: optimization starts from the saved parameters, so it waits for unsaved changes (§Optimization). */}
          <form.Subscribe selector={(state) => state.isDirty}>
            {(isDirty) => (
              <SettingsLinkRow label={_(msg`mobile.presets.optimize`)} isDisabled={isDirty} onPress={onOptimize} />
            )}
          </form.Subscribe>
        </SettingsSection>
        {optimizer && (
          <form.Subscribe selector={(state) => isRescheduleOffered(algorithm.content, state.values.content)}>
            {(isOffered) =>
              isOffered && (
                <SettingsSection>
                  <SettingsSwitchRow
                    label={_(msg`mobile.presets.reschedule`)}
                    value={isRescheduling}
                    onChange={setIsRescheduling}
                  />
                </SettingsSection>
              )
            }
          </form.Subscribe>
        )}
        {/* WHY: the dates only inform, so they read as footnote text, not as rows in a group that look tappable. */}
        <View style={styles.dates}>
          <Text style={[styles.dateText, { color: colors.muted }]}>
            {_(msg`mobile.presets.created-at`)}: {formatTimestamp(algorithm.createdAt, "datetime")}
          </Text>
          {algorithm.updatedAt && (
            <Text style={[styles.dateText, { color: colors.muted }]}>
              {_(msg`mobile.presets.updated-at`)}: {formatTimestamp(algorithm.updatedAt, "datetime")}
            </Text>
          )}
        </View>
        <SettingsSection>
          <SettingsLinkRow label={_(msg`mobile.presets.clone`)} onPress={onClone} />
        </SettingsSection>
        <DeletePreset algorithm={algorithm} onDeleted={closeAfterSave} />
      </ScrollView>
      <form.Subscribe selector={(state) => [state.isDirty, state.isSubmitting] as const}>
        {([isDirty, isSubmitting]) => (
          <FormHeaderActions
            saveLabel={_(msg`mobile.presets.save`)}
            isDirty={isDirty && !isClosing}
            isSubmitting={isSubmitting}
            onSave={() => void form.handleSubmit()}
          />
        )}
      </form.Subscribe>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  message: { padding: 16 },
  content: { padding: 16, gap: 24 },
  footer: { fontSize: 13 },
  dates: { paddingHorizontal: 16, gap: 4 },
  dateText: { fontSize: 15 },
  label: { fontSize: 17 },
  // WHY: the field takes the row's width past its label, and its text ends at the row's edge, as iOS form rows do.
  lineInput: { flex: 1, minHeight: 32, fontSize: 17, textAlign: "right" },
  multiline: { minHeight: 88, padding: 16, fontSize: 17, textAlignVertical: "top" },
  weights: { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontSize: 15 },
  number: { minWidth: 64, minHeight: 36, borderRadius: 8, paddingHorizontal: 10, fontSize: 17, textAlign: "right" },
  stepLead: { flexDirection: "row", alignItems: "center", gap: 12, flexShrink: 1 },
  stepValue: { flexDirection: "row", alignItems: "center", gap: 8 },
});
