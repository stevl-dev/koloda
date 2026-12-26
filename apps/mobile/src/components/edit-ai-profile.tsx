import { AI_PROVIDER_LABELS } from "@koloda/ai";
import type { AIProfile } from "@koloda/ai";
import { formatAppError } from "@koloda/app";
import { queryKeys } from "@koloda/core-react";
import { AI_PROVIDER_FORM_CONFIG, getEditDefaultValues, getEditSchema } from "@koloda/settings-react/ai-settings";
import type { AIProfileFormValues } from "@koloda/settings-react/ai-settings";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { AIProfileFields, refreshAIProfiles, validateAIProfile } from "./ai-profile-fields";
import type { AIProfileErrors } from "./ai-profile-fields";
import { FormHeaderActions } from "./form-header-actions";
import { SettingsLinkRow, SettingsRow, SettingsSection } from "./settings-section";
import { useCloseAfterSave } from "./use-close-after-save";

export type EditAIProfileProps = {
  profile: AIProfile;
  onModels: () => void;
  onDone: () => void;
};

export function EditAIProfile({ profile, onModels, onDone }: EditAIProfileProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const queryClient = useQueryClient();
  const { updateAIProfileMutation, removeAIProfileMutation } = useMobileQueries();
  // WHY: reset, not remove or invalidate. Removing leaves a chat still open beneath this screen on the old list, and
  // invalidating leaves the old list for the next reader, since model queries do not refetch on mount.
  const resetModels = () => void queryClient.resetQueries({ queryKey: queryKeys.ai.models(profile.id) });
  const update = useMutation({
    ...updateAIProfileMutation(),
    onSuccess: () => {
      refreshAIProfiles(queryClient);
      resetModels();
    },
  });
  const removal = useMutation({ ...removeAIProfileMutation(), onSuccess: () => refreshAIProfiles(queryClient) });
  const provider = profile.secrets.provider;
  const config = AI_PROVIDER_FORM_CONFIG[provider];
  const hasSecrets = profile.hasSecrets ?? false;
  const hasBaseUrlField = config.fields.some((field) => field.type === "baseUrl");
  const [initialValues] = useState<AIProfileFormValues>(() => getEditDefaultValues(config, profile));
  const [values, setValues] = useState<AIProfileFormValues>(initialValues);
  const [storedKey, setStoredKey] = useState<"stored" | "replacing" | undefined>(hasSecrets ? "stored" : undefined);
  const [errors, setErrors] = useState<AIProfileErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const { isClosing, closeAfterSave } = useCloseAfterSave(onDone);
  const isDirty = storedKey === "replacing" || JSON.stringify(values) !== JSON.stringify(initialValues);

  const save = async () => {
    const result = validateAIProfile(getEditSchema(config, hasSecrets), values, _);
    setErrors(result.isValid ? {} : result.errors);
    setFormError(null);
    if (!result.isValid) return;
    // WHY: as on desktop, the title is always sent, an empty one included, since an omitted title means unchanged.
    // A title-only edit omits the secrets, so the stored key stays; a provider with a base URL always sends them,
    // and a blank key there keeps the stored one.
    const hasNewApiKey = Boolean(values.apiKey?.trim());
    const data =
      hasNewApiKey || hasBaseUrlField
        ? { id: profile.id, title: values.title, secrets: config.toSecrets(values) }
        : { id: profile.id, title: values.title };
    try {
      await update.mutateAsync(data);
    } catch (error) {
      setFormError(formatAppError(error, _).message);
      return;
    }
    closeAfterSave();
  };

  const confirmDelete = () =>
    Alert.alert(
      _(msg`mobile.settings.ai.delete.title`),
      _(msg`mobile.settings.ai.delete.message`),
      [
        { text: _(msg`mobile.settings.ai.delete.cancel`), style: "cancel" },
        {
          text: _(msg`mobile.settings.ai.delete.confirm`),
          style: "destructive",
          onPress: () => removal.mutate({ id: profile.id }, { onSuccess: closeAfterSave }),
        },
      ],
      { cancelable: true },
    );

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {formError && (
          <Text accessibilityRole="alert" style={{ color: colors.danger }}>
            {formError}
          </Text>
        )}
        <AIProfileFields
          fields={config.fields}
          values={values}
          errors={errors}
          onChange={setValues}
          providerRow={
            <SettingsRow label={_(msg`mobile.settings.ai.provider`)}>
              <Text style={[styles.detail, { color: colors.muted }]}>{AI_PROVIDER_LABELS[provider]}</Text>
            </SettingsRow>
          }
          storedKey={storedKey}
          onReplaceKey={() => {
            setValues((current) => ({ ...current, apiKey: "" }));
            setStoredKey("replacing");
          }}
        />
        <SettingsSection>
          <SettingsLinkRow
            label={_(msg`mobile.settings.ai.models`)}
            onPress={() => {
              // WHY: the models screen fetches on every open (AI-PROVIDERS.md §Allowlist).
              resetModels();
              onModels();
            }}
          />
        </SettingsSection>
        <SettingsSection
          footer={
            removal.error && (
              <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
                {formatAppError(removal.error, _).message}
              </Text>
            )
          }
        >
          <SettingsLinkRow
            label={_(msg`mobile.settings.ai.delete`)}
            isAction
            isDestructive
            onPress={() => {
              if (!removal.isPending) confirmDelete();
            }}
          />
        </SettingsSection>
      </ScrollView>
      <FormHeaderActions
        saveLabel={_(msg`mobile.settings.ai.save`)}
        isDirty={isDirty && !isClosing}
        isSubmitting={update.isPending}
        onSave={() => void save()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 24 },
  detail: { fontSize: 17 },
  error: { fontSize: 13 },
});
