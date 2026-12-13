import { AI_PROVIDER_LABELS, AI_PROVIDERS } from "@koloda/ai";
import type { AiProvider } from "@koloda/ai";
import { formatAppError } from "@koloda/app";
import { AI_PROVIDER_FORM_CONFIG, getAddDefaultValues } from "@koloda/settings-react/ai-settings";
import type { AIProfileFormValues } from "@koloda/settings-react/ai-settings";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { AIProfileFields, refreshAIProfiles, validateAIProfile } from "./ai-profile-fields";
import type { AIProfileErrors } from "./ai-profile-fields";
import { FormHeaderActions } from "./form-header-actions";
import { MenuPicker } from "./menu-picker";
import { SettingsRow } from "./settings-section";
import { useCloseAfterSave } from "./use-close-after-save";

const DEFAULT_PROVIDER: AiProvider = "openrouter";

export type AddAIProfileProps = {
  onAdded: () => void;
};

export function AddAIProfile({ onAdded }: AddAIProfileProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const queryClient = useQueryClient();
  const { addAIProfileMutation } = useMobileQueries();
  const { mutateAsync, isPending } = useMutation({
    ...addAIProfileMutation(),
    onSuccess: () => refreshAIProfiles(queryClient),
  });
  const [provider, setProvider] = useState<AiProvider>(DEFAULT_PROVIDER);
  const [values, setValues] = useState<AIProfileFormValues>(() =>
    getAddDefaultValues(AI_PROVIDER_FORM_CONFIG[DEFAULT_PROVIDER]),
  );
  const [errors, setErrors] = useState<AIProfileErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isTouched, setIsTouched] = useState(false);
  const { isClosing, closeAfterSave } = useCloseAfterSave(onAdded);
  const config = AI_PROVIDER_FORM_CONFIG[provider];

  const changeProvider = (next: string) => {
    const nextProvider = next as AiProvider;
    setProvider(nextProvider);
    // WHY: every provider has a title; the other fields are each provider's own, so only they reset.
    setValues({ ...getAddDefaultValues(AI_PROVIDER_FORM_CONFIG[nextProvider]), title: values.title });
    setErrors({});
    setIsTouched(true);
  };

  const submit = async () => {
    const result = validateAIProfile(config.schema, values, _);
    setErrors(result.isValid ? {} : result.errors);
    setFormError(null);
    if (!result.isValid) return;
    try {
      await mutateAsync({ title: values.title || undefined, secrets: config.toSecrets(values) });
    } catch (error) {
      setFormError(formatAppError(error, _).message);
      return;
    }
    closeAfterSave();
  };

  const providerLabel = _(msg`mobile.settings.ai.provider`);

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
          onChange={(next) => {
            setValues(next);
            setIsTouched(true);
          }}
          providerRow={
            <SettingsRow label={providerLabel}>
              <MenuPicker
                label={providerLabel}
                choices={AI_PROVIDERS.map((id) => ({ value: id, label: AI_PROVIDER_LABELS[id] }))}
                value={provider}
                onChange={changeProvider}
              />
            </SettingsRow>
          }
        />
      </ScrollView>
      <FormHeaderActions
        saveLabel={_(msg`mobile.settings.ai.add.submit`)}
        isDirty={isTouched && !isClosing}
        isSubmitting={isPending}
        onSave={() => void submit()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 24 },
});
