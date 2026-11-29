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
import { ActionButton } from "./action-button";
import { AIProfileFields, refreshAIProfiles, validateAIProfile } from "./ai-profile-fields";
import type { AIProfileErrors } from "./ai-profile-fields";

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
  const update = useMutation({ ...updateAIProfileMutation(), onSuccess: () => refreshAIProfiles(queryClient) });
  const removal = useMutation({ ...removeAIProfileMutation(), onSuccess: () => refreshAIProfiles(queryClient) });
  const provider = profile.secrets.provider;
  const config = AI_PROVIDER_FORM_CONFIG[provider];
  const hasSecrets = profile.hasSecrets ?? false;
  const hasBaseUrlField = config.fields.some((field) => field.type === "baseUrl");
  const [values, setValues] = useState<AIProfileFormValues>(() => getEditDefaultValues(config, profile));
  const [storedKey, setStoredKey] = useState<"stored" | "replacing" | undefined>(hasSecrets ? "stored" : undefined);
  const [errors, setErrors] = useState<AIProfileErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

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
    onDone();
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
          onPress: () => removal.mutate({ id: profile.id }, { onSuccess: onDone }),
        },
      ],
      { cancelable: true },
    );

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={{ color: colors.muted }}>{AI_PROVIDER_LABELS[provider]}</Text>
        <AIProfileFields
          fields={config.fields}
          values={values}
          errors={errors}
          onChange={setValues}
          storedKey={storedKey}
          onReplaceKey={() => {
            setValues((current) => ({ ...current, apiKey: "" }));
            setStoredKey("replacing");
          }}
        />
        <View style={styles.row}>
          <ActionButton
            label={_(msg`mobile.settings.ai.models`)}
            onPress={() => {
              // WHY: the models screen fetches on every open (AI-PROVIDERS.md §Allowlist), and model queries do not
              // refetch on mount, so the cached list is dropped first.
              queryClient.removeQueries({ queryKey: queryKeys.ai.models(profile.id) });
              onModels();
            }}
          />
        </View>
        <View style={styles.row}>
          <ActionButton
            label={_(msg`mobile.settings.ai.delete`)}
            isDanger
            isDisabled={removal.isPending}
            onPress={confirmDelete}
          />
        </View>
        {removal.error && (
          <Text accessibilityRole="alert" style={{ color: colors.danger }}>
            {formatAppError(removal.error, _).message}
          </Text>
        )}
      </ScrollView>
      <View style={styles.actions}>
        {formError && (
          <Text accessibilityRole="alert" style={{ color: colors.danger }}>
            {formError}
          </Text>
        )}
        <View style={styles.row}>
          <ActionButton
            label={_(msg`mobile.settings.ai.save`)}
            isDisabled={update.isPending}
            onPress={() => void save()}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 20 },
  actions: { padding: 16, gap: 8 },
  row: { flexDirection: "row" },
});
