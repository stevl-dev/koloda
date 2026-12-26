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
import { Pressable, StyleSheet, Text, TextInput } from "react-native";
import type { ZodType } from "zod";
import { useAppColors } from "../colors";
import { SettingsLinkRow, SettingsRow, SettingsSection } from "./settings-section";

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
  // WHY: the provider leads the group of the profile's one-line fields, as a row of its own.
  providerRow: ReactNode;
  // WHY: public profiles never return the key, so an edit shows Replace while a key is "stored", and the field once it
  // is "replacing" (AI-PROVIDERS.md §Editing a Profile).
  storedKey?: "stored" | "replacing";
  onReplaceKey?: () => void;
};

// WHY: named by what a line field is not, so a new field type has no label below and fails to compile, instead of
// showing nothing on the phone.
type LineField = AIProfileProviderField & { type: Exclude<AIProfileProviderField["type"], "headers" | "modelIds"> };

function isLineField(field: AIProfileProviderField): field is LineField {
  return field.type !== "headers" && field.type !== "modelIds";
}

export function AIProfileFields({
  fields,
  values,
  errors,
  onChange,
  providerRow,
  storedKey,
  onReplaceKey,
}: AIProfileFieldsProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const set = (patch: Partial<AIProfileFormValues>) => onChange({ ...values, ...patch });
  const errorText = (keys: string[]): ReactNode => {
    const messages = keys.flatMap((key) => errors[key] ?? []);
    return messages.length > 0
      ? messages.map((message) => (
          <Text key={message} accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
            {message}
          </Text>
        ))
      : null;
  };
  const labels = {
    title: _(msg`mobile.settings.ai.field.title`),
    baseUrl: _(msg`mobile.settings.ai.field.base-url`),
    apiKey: _(msg`mobile.settings.ai.field.api-key`),
    modelIds: _(msg`mobile.settings.ai.field.model-ids`),
  };
  const lineFields = fields.filter(isLineField);
  const modelIdsField = fields.find((field) => field.type === "modelIds");
  const hasHeaders = fields.some((field) => field.type === "headers");

  return (
    <>
      <SettingsSection footer={errorText(lineFields.map((field) => field.type))}>
        {providerRow}
        {lineFields.map((field) => {
          const label = labels[field.type];
          if (field.type === "apiKey" && storedKey === "stored") {
            return (
              <SettingsRow key={field.type} label={label}>
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => onReplaceKey?.()}>
                  <Text style={[styles.value, { color: colors.link }]}>
                    {_(msg`mobile.settings.ai.field.api-key.replace`)}
                  </Text>
                </Pressable>
              </SettingsRow>
            );
          }
          return (
            <SettingsRow key={field.type} label={label}>
              <TextInput
                accessibilityLabel={label}
                autoFocus={field.type === "apiKey" && storedKey === "replacing"}
                autoCapitalize={field.type === "title" ? "sentences" : "none"}
                autoCorrect={field.type === "title"}
                keyboardType={field.type === "baseUrl" ? "url" : "default"}
                placeholder={
                  field.type === "title"
                    ? _(msg`mobile.settings.ai.untitled`)
                    : field.type === "baseUrl"
                      ? field.defaultValue
                      : undefined
                }
                placeholderTextColor={colors.muted}
                secureTextEntry={field.type === "apiKey"}
                value={values[field.type] ?? ""}
                onChangeText={(text) => set({ [field.type]: text })}
                style={[styles.lineInput, { color: colors.text }]}
              />
            </SettingsRow>
          );
        })}
      </SettingsSection>
      {modelIdsField && (
        <SettingsSection title={labels.modelIds} footer={errorText(["modelIds"])}>
          <TextInput
            accessibilityLabel={labels.modelIds}
            autoCapitalize="none"
            autoCorrect={false}
            multiline
            placeholder={_(msg`mobile.settings.ai.field.model-ids.placeholder`)}
            placeholderTextColor={colors.muted}
            value={values.modelIds ?? ""}
            onChangeText={(modelIds) => set({ modelIds })}
            style={[styles.multiline, { color: colors.text }]}
          />
        </SettingsSection>
      )}
      {hasHeaders && (
        <HeaderRows
          rows={values.headers ?? []}
          footer={errorText(Object.keys(errors).filter((key) => key.startsWith("headers.")))}
          onChange={(headers) => set({ headers })}
        />
      )}
    </>
  );
}

type HeaderRowsProps = {
  rows: AIProfileHeaderRow[];
  footer: ReactNode;
  onChange: (rows: AIProfileHeaderRow[]) => void;
};

function HeaderRows({ rows, footer, onChange }: HeaderRowsProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const setRow = (index: number, patch: Partial<AIProfileHeaderRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <SettingsSection title={_(msg`mobile.settings.ai.field.headers`)} footer={footer}>
      {rows.flatMap((row, index) => {
        const rowNumber = index + 1;
        const nameLabel = _(msg`mobile.settings.ai.field.headers.name.${rowNumber}`);
        const valueLabel = _(msg`mobile.settings.ai.field.headers.value.${rowNumber}`);
        return [
          <SettingsRow key={`${index}-name`}>
            <TextInput
              accessibilityLabel={nameLabel}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder={nameLabel}
              placeholderTextColor={colors.muted}
              value={row.name}
              onChangeText={(name) => setRow(index, { name })}
              style={[styles.headerInput, { color: colors.text }]}
            />
          </SettingsRow>,
          <SettingsRow key={`${index}-value`}>
            <TextInput
              accessibilityLabel={valueLabel}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder={row.isStored ? _(msg`mobile.settings.ai.field.headers.stored`) : valueLabel}
              placeholderTextColor={colors.muted}
              value={row.value}
              onChangeText={(value) => setRow(index, { value })}
              style={[styles.headerInput, { color: colors.text }]}
            />
          </SettingsRow>,
          <SettingsLinkRow
            key={`${index}-remove`}
            label={_(msg`mobile.settings.ai.field.headers.remove.${rowNumber}`)}
            isAction
            isDestructive
            onPress={() => onChange(rows.filter((_row, i) => i !== index))}
          />,
        ];
      })}
      <SettingsLinkRow
        label={_(msg`mobile.settings.ai.field.headers.add`)}
        isAction
        onPress={() => onChange([...rows, { name: "", value: "", isStored: false }])}
      />
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  value: { fontSize: 17 },
  // WHY: the field takes the row's width past its label, and its text ends at the row's edge, as iOS form rows do.
  lineInput: { flex: 1, minHeight: 32, fontSize: 17, textAlign: "right" },
  headerInput: { flex: 1, minHeight: 32, fontSize: 17 },
  multiline: { minHeight: 88, padding: 16, fontSize: 17, textAlignVertical: "top" },
  error: { fontSize: 13 },
});
