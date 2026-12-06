import { AppError, formatAppError } from "@koloda/app";
import type { ErrorCode } from "@koloda/app";
import { queryKeys } from "@koloda/core-react";
import { isPlainHttpToPublicHost } from "@koloda/settings-react/ai-settings";
import type {
  AIProfileFormValues,
  AIProfileHeaderRow,
  AIProfileProviderField,
} from "@koloda/settings-react/ai-settings";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import type { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import type { ZodType } from "zod";
import { useAppColors } from "../colors";
import { ActionButton } from "./action-button";

// WHY: a mutation-level refresh, so a write that settles after its screen closes still refreshes the list.
export function refreshAIProfiles(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.ai.profiles() });
  void queryClient.invalidateQueries({ queryKey: queryKeys.settings.detail("ai") });
}

// WHY: keyed by the issue's path, so a header row's name and value each show their own error ("headers.0.name").
export type AIProfileErrors = Partial<Record<string, string[]>>;

export function validateAIProfile(
  schema: ZodType,
  values: AIProfileFormValues,
  _: I18n["_"],
): { isValid: true } | { isValid: false; errors: AIProfileErrors } {
  const codes: { key: string; code: ErrorCode }[] = [];
  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    for (const issue of parsed.error.issues)
      codes.push({ key: issue.path.join("."), code: issue.message as ErrorCode });
  }
  // WHY: release builds let Android send plain http anywhere, so the phone itself keeps it to this phone and the
  // local network (AI-PROVIDERS.md §Mobile App). The shared schema allows it, since desktop only warns.
  if (isPlainHttpToPublicHost(values.baseUrl ?? "")) codes.push({ key: "baseUrl", code: "ai.plain-http-public-host" });
  if (codes.length === 0) return { isValid: true };
  const errors: AIProfileErrors = {};
  for (const { key, code } of codes) {
    errors[key] = [...(errors[key] ?? []), formatAppError(new AppError(code), _).message];
  }
  return { isValid: false, errors };
}

export type AIProfileFieldsProps = {
  fields: AIProfileProviderField[];
  values: AIProfileFormValues;
  errors: AIProfileErrors;
  onChange: (values: AIProfileFormValues) => void;
  // WHY: public profiles never return the key, so an edit shows Replace while a key is "stored", and the field once it
  // is "replacing" (AI-PROVIDERS.md §Editing a Profile).
  storedKey?: "stored" | "replacing";
  onReplaceKey?: () => void;
};

export function AIProfileFields({ fields, values, errors, onChange, storedKey, onReplaceKey }: AIProfileFieldsProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const inputStyle = [
    styles.input,
    { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface },
  ];
  const set = (patch: Partial<AIProfileFormValues>) => onChange({ ...values, ...patch });
  const errorText = (key: string): ReactNode =>
    errors[key]?.map((message) => (
      <Text key={message} accessibilityRole="alert" style={{ color: colors.danger }}>
        {message}
      </Text>
    ));

  return fields.map((field) => {
    if (field.type === "headers") {
      return (
        <HeaderRows
          key="headers"
          rows={values.headers ?? []}
          errorText={errorText}
          onChange={(headers) => set({ headers })}
        />
      );
    }
    const label = {
      title: _(msg`mobile.settings.ai.field.title`),
      baseUrl: _(msg`mobile.settings.ai.field.base-url`),
      apiKey: _(msg`mobile.settings.ai.field.api-key`),
      modelIds: _(msg`mobile.settings.ai.field.model-ids`),
    }[field.type];
    const value = values[field.type] ?? "";
    return (
      <View key={field.type} style={styles.field}>
        <Text style={{ color: colors.muted }}>{label}</Text>
        {field.type === "apiKey" && storedKey === "stored" ? (
          <ActionButton label={_(msg`mobile.settings.ai.field.api-key.replace`)} onPress={() => onReplaceKey?.()} />
        ) : (
          <TextInput
            accessibilityLabel={label}
            autoFocus={field.type === "apiKey" && storedKey === "replacing"}
            autoCapitalize={field.type === "title" ? "sentences" : "none"}
            autoCorrect={field.type === "title"}
            keyboardType={field.type === "baseUrl" ? "url" : "default"}
            multiline={field.type === "modelIds"}
            placeholder={
              field.type === "title"
                ? _(msg`mobile.settings.ai.untitled`)
                : field.type === "modelIds"
                  ? _(msg`mobile.settings.ai.field.model-ids.placeholder`)
                  : field.type === "baseUrl"
                    ? field.defaultValue
                    : undefined
            }
            placeholderTextColor={colors.muted}
            secureTextEntry={field.type === "apiKey"}
            value={value}
            onChangeText={(text) => set({ [field.type]: text })}
            style={[inputStyle, field.type === "modelIds" && styles.multiline]}
          />
        )}
        {errorText(field.type)}
      </View>
    );
  });
}

type HeaderRowsProps = {
  rows: AIProfileHeaderRow[];
  errorText: (key: string) => ReactNode;
  onChange: (rows: AIProfileHeaderRow[]) => void;
};

function HeaderRows({ rows, errorText, onChange }: HeaderRowsProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const inputStyle = [
    styles.input,
    { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface },
  ];
  const setRow = (index: number, patch: Partial<AIProfileHeaderRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <View style={styles.field}>
      <Text style={{ color: colors.muted }}>{_(msg`mobile.settings.ai.field.headers`)}</Text>
      {rows.map((row, index) => {
        const rowNumber = index + 1;
        return (
          <View key={index} style={styles.header}>
            <TextInput
              accessibilityLabel={_(msg`mobile.settings.ai.field.headers.name.${rowNumber}`)}
              autoCapitalize="none"
              autoCorrect={false}
              value={row.name}
              onChangeText={(name) => setRow(index, { name })}
              style={inputStyle}
            />
            {errorText(`headers.${index}.name`)}
            <TextInput
              accessibilityLabel={_(msg`mobile.settings.ai.field.headers.value.${rowNumber}`)}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder={row.isStored ? _(msg`mobile.settings.ai.field.headers.stored`) : undefined}
              placeholderTextColor={colors.muted}
              value={row.value}
              onChangeText={(value) => setRow(index, { value })}
              style={inputStyle}
            />
            {errorText(`headers.${index}.value`)}
            <ActionButton
              label={_(msg`mobile.settings.ai.field.headers.remove.${rowNumber}`)}
              onPress={() => onChange(rows.filter((_row, i) => i !== index))}
            />
          </View>
        );
      })}
      <ActionButton
        label={_(msg`mobile.settings.ai.field.headers.add`)}
        onPress={() => onChange([...rows, { name: "", value: "", isStored: false }])}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  header: { gap: 6 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  multiline: { minHeight: 88, paddingVertical: 10, textAlignVertical: "top" },
});
