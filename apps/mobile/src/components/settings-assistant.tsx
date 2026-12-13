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
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { AboveTabBar } from "./above-tab-bar";
import { ActionButton } from "./action-button";
import { ChoiceGroup } from "./choice-group";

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
        <View style={styles.section}>
          <form.Subscribe selector={(state) => [state.values.chatPromptMode, state.values.chatPromptTemplate] as const}>
            {([mode, template]) => (
              <>
                <ChoiceGroup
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
                {mode === "default" ? (
                  <Text selectable style={[styles.prompt, { color: colors.muted, borderColor: colors.border }]}>
                    {DEFAULT_CHAT_PROMPT_TEMPLATE}
                  </Text>
                ) : (
                  <TextInput
                    accessibilityLabel={_(msg`mobile.settings.assistant.prompt.text`)}
                    multiline
                    value={template ?? ""}
                    onChangeText={(next) => form.setFieldValue("chatPromptTemplate", next)}
                    style={[
                      styles.prompt,
                      { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface },
                    ]}
                  />
                )}
              </>
            )}
          </form.Subscribe>
          {errorText("chatPromptTemplate")}
        </View>
        <View style={styles.section}>
          <form.Field name="temperature">
            {(field) => (
              <TemperatureInput
                label={_(msg`mobile.settings.assistant.temperature`)}
                value={field.state.value}
                onChange={field.handleChange}
              />
            )}
          </form.Field>
          {errorText("temperature")}
        </View>
      </ScrollView>
      <form.Subscribe selector={(state) => [state.isDirty, state.isSubmitting] as const}>
        {([isDirty, isSubmitting]) => (
          <AboveTabBar>
            <View style={styles.actions}>
              <ActionButton
                label={_(msg`mobile.settings.assistant.discard`)}
                isDisabled={!isDirty || isSubmitting}
                onPress={() => {
                  setErrors({});
                  form.reset();
                }}
              />
              <ActionButton
                label={_(msg`mobile.settings.assistant.save`)}
                isDisabled={!isDirty || isSubmitting}
                onPress={() => void form.handleSubmit()}
              />
            </View>
          </AboveTabBar>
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
  onChange: (value: number) => void;
};

function TemperatureInput({ label, value, onChange }: TemperatureInputProps) {
  const colors = useAppColors();
  const [text, setText] = useState(`${value}`);

  // WHY: the field keeps what was typed, so "1." can still become "1.5"; it shows the value again only when the
  // value changed from outside, as Discard does.
  useEffect(() => {
    setText((current) => (parseTemperature(current) === value ? current : `${value}`));
  }, [value]);

  return (
    <View style={styles.field}>
      <Text style={{ color: colors.muted }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        keyboardType="decimal-pad"
        selectTextOnFocus
        value={text}
        onChangeText={(next) => {
          setText(next);
          // WHY: a cleared or unreadable field keeps the last number, as the phone's other number fields do; the
          // value keeps the desktop slider's 0.1 steps (ASSISTANT-SETTINGS.md §Temperature).
          const parsed = parseTemperature(next);
          if (parsed !== null) onChange(parsed);
        }}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  message: { padding: 16 },
  content: { padding: 16, gap: 24 },
  section: { gap: 12 },
  field: { gap: 4 },
  prompt: { minHeight: 160, borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 15, textAlignVertical: "top" },
  input: { minHeight: 44, minWidth: 88, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 17 },
  actions: { flexDirection: "row", gap: 12, padding: 16 },
});
