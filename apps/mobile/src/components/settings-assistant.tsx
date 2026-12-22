import {
  assistantSettingsFormSchema,
  assistantSettingsValidation,
  DEFAULT_CHAT_PROMPT_TEMPLATE,
  GENERATION_TEMPERATURE,
  resolveChatPromptMode,
} from "@koloda/ai";
import type { AssistantSettings, ChatPromptMode } from "@koloda/ai";
import { AppError, formatAppError } from "@koloda/app";
import type { ErrorCode } from "@koloda/app";
import { queryKeys } from "@koloda/core-react";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { FormHeaderActions } from "./form-header-actions";
import { SegmentedChoice } from "./segmented-choice";
import { SettingsControl, SettingsRow, SettingsSection } from "./settings-section";

// WHY: errors group by the field they concern, so each shows under it; "form" holds the ones the save itself returned.
type ErrorsByField = Partial<Record<"chatPromptTemplate" | "temperature" | "form", string[]>>;

function toFormValues(assistant: AssistantSettings | undefined) {
  return {
    temperature: assistant?.temperature ?? GENERATION_TEMPERATURE,
    chatPromptTemplate: assistant?.chatPromptTemplate ?? null,
    chatPromptMode: resolveChatPromptMode(assistant ?? {}),
  };
}

export function SettingsAssistant() {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { getSettingsQuery } = useMobileQueries();
  const { data, error, isSuccess } = useQuery(getSettingsQuery("ai"));

  if (error) {
    return <Text style={[styles.message, { color: colors.danger }]}>{_(msg`mobile.settings.assistant.error`)}</Text>;
  }
  if (!isSuccess) return null;
  return <SettingsAssistantForm assistant={data?.content?.assistant} />;
}

type SettingsAssistantFormProps = {
  assistant: AssistantSettings | undefined;
};

function SettingsAssistantForm({ assistant }: SettingsAssistantFormProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const queryClient = useQueryClient();
  const { patchSettingsMutation } = useMobileQueries();
  const { mutateAsync } = useMutation(patchSettingsMutation<"ai">());
  const [errors, setErrors] = useState<ErrorsByField>({});
  // WHY: the text as typed, such as "0.", which is no number yet; null shows the value Save writes. It lives here, since
  // Save keeps the field focused and no blur clears it.
  const [temperatureDraft, setTemperatureDraft] = useState<string | null>(null);
  const messageOf = (code: string) => formatAppError(new AppError(code as ErrorCode), _).message;

  const form = useForm({
    defaultValues: toFormValues(assistant),
    onSubmit: async ({ formApi, value }) => {
      const parsed = assistantSettingsFormSchema.safeParse(value);
      if (!parsed.success) {
        const next: ErrorsByField = {};
        for (const issue of parsed.error.issues) {
          const field = String(issue.path[0]) as keyof ErrorsByField;
          next[field] = [...new Set([...(next[field] ?? []), messageOf(issue.message)])];
        }
        setErrors(next);
        return;
      }
      try {
        const returning = await mutateAsync({
          name: "ai",
          content: { assistant: assistantSettingsValidation.parse(parsed.data) },
        });
        queryClient.setQueryData(queryKeys.settings.detail("ai"), returning);
      } catch (error) {
        setErrors({ form: [formatAppError(error, _).message] });
        return;
      }
      setErrors({});
      setTemperatureDraft(null);
      // WHY: reset must receive the saved values; a bare reset() restores the values from before the save.
      formApi.reset(value);
    },
  });

  const errorText = (field: keyof ErrorsByField) =>
    errors[field]?.map((message) => (
      <Text key={message} accessibilityRole="alert" style={{ color: colors.danger }}>
        {message}
      </Text>
    ));
  const promptLabel = _(msg`mobile.settings.assistant.prompt`);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {errorText("form")}
        {/* WHY: the built-in prompt runs several screens long, so the one-line temperature comes first, where it is
            seen without scrolling past it. */}
        <SettingsSection footer={errorText("temperature")}>
          <form.Field name="temperature">
            {(field) => (
              <SettingsRow label={_(msg`mobile.settings.assistant.temperature`)}>
                <TemperatureInput
                  label={_(msg`mobile.settings.assistant.temperature`)}
                  value={field.state.value}
                  draft={temperatureDraft}
                  onDraftChange={setTemperatureDraft}
                  onChange={field.handleChange}
                />
              </SettingsRow>
            )}
          </form.Field>
        </SettingsSection>
        <form.Subscribe selector={(state) => [state.values.chatPromptMode, state.values.chatPromptTemplate] as const}>
          {([mode, template]) => (
            <View style={styles.promptGroup}>
              <SettingsControl title={promptLabel}>
                <SegmentedChoice
                  label={promptLabel}
                  choices={[
                    { value: "default", label: _(msg`mobile.settings.assistant.prompt.default`) },
                    { value: "custom", label: _(msg`mobile.settings.assistant.prompt.custom`) },
                  ]}
                  value={mode}
                  onChange={(next) => {
                    // WHY: the first switch to Custom has no draft yet, so it starts from the built-in prompt;
                    // switching to Default must not write it (ASSISTANT-SETTINGS.md §Prompt Template).
                    if (next === "custom" && template === null) {
                      form.setFieldValue("chatPromptTemplate", DEFAULT_CHAT_PROMPT_TEMPLATE);
                    }
                    form.setFieldValue("chatPromptMode", next as ChatPromptMode);
                  }}
                />
              </SettingsControl>
              <SettingsSection footer={errorText("chatPromptTemplate")}>
                {mode === "default" ? (
                  <Text selectable style={[styles.prompt, { color: colors.muted }]}>
                    {DEFAULT_CHAT_PROMPT_TEMPLATE}
                  </Text>
                ) : (
                  <TextInput
                    accessibilityLabel={_(msg`mobile.settings.assistant.prompt.text`)}
                    multiline
                    value={template ?? ""}
                    onChangeText={(next) => form.setFieldValue("chatPromptTemplate", next)}
                    style={[styles.prompt, { color: colors.text }]}
                  />
                )}
              </SettingsSection>
            </View>
          )}
        </form.Subscribe>
      </ScrollView>
      <form.Subscribe selector={(state) => [state.isDirty, state.isSubmitting] as const}>
        {([isDirty, isSubmitting]) => (
          <FormHeaderActions
            saveLabel={_(msg`mobile.settings.assistant.save`)}
            isDirty={isDirty}
            isSubmitting={isSubmitting}
            onSave={() => void form.handleSubmit()}
          />
        )}
      </form.Subscribe>
    </View>
  );
}

function parseTemperature(text: string): number | null {
  const value = Number(text.replace(",", "."));
  return text.trim() === "" || !Number.isFinite(value) ? null : Math.round(value * 10) / 10;
}

type TemperatureInputProps = {
  label: string;
  value: number;
  draft: string | null;
  onDraftChange: (draft: string | null) => void;
  onChange: (value: number) => void;
};

function TemperatureInput({ label, value, draft, onDraftChange, onChange }: TemperatureInputProps) {
  const colors = useAppColors();

  return (
    <TextInput
      accessibilityLabel={label}
      keyboardType="decimal-pad"
      selectTextOnFocus
      value={draft ?? `${value}`}
      onBlur={() => onDraftChange(null)}
      onChangeText={(next) => {
        onDraftChange(next);
        // WHY: a cleared or unreadable field keeps the last number, as the phone's other number fields do; the
        // value keeps the desktop slider's 0.1 steps (ASSISTANT-SETTINGS.md §Temperature).
        const parsed = parseTemperature(next);
        if (parsed !== null) onChange(parsed);
      }}
      style={[styles.input, { color: colors.text, backgroundColor: colors.background }]}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  message: { padding: 16 },
  content: { padding: 16, gap: 24 },
  promptGroup: { gap: 12 },
  prompt: { minHeight: 160, padding: 16, fontSize: 15, textAlignVertical: "top" },
  input: { minWidth: 64, minHeight: 36, borderRadius: 8, paddingHorizontal: 10, fontSize: 17, textAlign: "right" },
});
