import type { AIProfile } from "@koloda/ai";
import { formatAppError } from "@koloda/app";
import { useAIProfilesModels } from "@koloda/ai-react/profiles";
import {
  buildSettingsModelRows,
  createAllowlistDraft,
  isSettingsModelRowSelected,
  setAllowlistMode,
  setAllowlistModelSelected,
  setInputModel,
  toWhitelistModelIdsUpdate,
} from "@koloda/settings-react/ai-settings";
import type { AllowlistDraft } from "@koloda/settings-react/ai-settings";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { ActionButton } from "./action-button";
import { refreshAIProfiles } from "./ai-profile-fields";
import { ChoiceGroup } from "./choice-group";
import { LabeledSwitch } from "./labeled-switch";

export type AIProfileModelsProps = {
  profile: AIProfile;
  onSaved: () => void;
};

export function AIProfileModels({ profile, onSaved }: AIProfileModelsProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const queryClient = useQueryClient();
  const { updateAIProfileMutation } = useMobileQueries();
  const update = useMutation({ ...updateAIProfileMutation(), onSuccess: () => refreshAIProfiles(queryClient) });
  const { byProfileId } = useAIProfilesModels([profile.id]);
  const models = byProfileId[profile.id];
  const [draft, setDraft] = useState<AllowlistDraft>(() => createAllowlistDraft(profile.whitelistModelIds));
  const [imageInputIds, setImageInputIds] = useState(() => profile.imageInputModelIds ?? []);
  const [pdfInputIds, setPdfInputIds] = useState(() => profile.pdfInputModelIds ?? []);
  const [search, setSearch] = useState("");
  const rows = buildSettingsModelRows(models?.models ?? [], draft, search);

  const save = () =>
    update.mutate(
      {
        id: profile.id,
        whitelistModelIds: toWhitelistModelIdsUpdate(draft),
        imageInputModelIds: imageInputIds,
        pdfInputModelIds: pdfInputIds,
      },
      { onSuccess: onSaved },
    );

  return (
    <View style={styles.screen}>
      <View style={styles.controls}>
        <ChoiceGroup
          label={_(msg`mobile.settings.ai.models.mode`)}
          choices={[
            { value: "all", label: _(msg`mobile.settings.ai.models.mode.all`) },
            { value: "selected", label: _(msg`mobile.settings.ai.models.mode.selected`) },
          ]}
          value={draft.mode}
          onChange={(mode) => setDraft((current) => setAllowlistMode(current, mode as AllowlistDraft["mode"]))}
        />
        <TextInput
          accessibilityLabel={_(msg`mobile.settings.ai.models.search`)}
          placeholder={_(msg`mobile.settings.ai.models.search`)}
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          value={search}
          onChangeText={setSearch}
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
        />
      </View>
      {models?.isLoading ? (
        <ActivityIndicator accessibilityLabel={_(msg`mobile.settings.ai.models.loading`)} color={colors.muted} />
      ) : models?.isError ? (
        <View style={styles.controls}>
          <Text accessibilityRole="alert" style={{ color: colors.danger }}>
            {_(msg`mobile.settings.ai.models.error`)}
          </Text>
          <View style={styles.row}>
            <ActionButton label={_(msg`mobile.settings.ai.models.retry`)} onPress={models.refetch} />
          </View>
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(row) => row.id}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <Text style={[styles.message, { color: colors.muted }]}>{_(msg`mobile.settings.ai.models.empty`)}</Text>
          }
          renderItem={({ item }) => {
            const isChecked = isSettingsModelRowSelected(draft, item.id);
            const isDisabled = draft.mode === "all";
            const { name } = item;
            return (
              <View style={[styles.model, { borderColor: colors.border }]}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={name}
                  accessibilityState={{ checked: isChecked, disabled: isDisabled }}
                  disabled={isDisabled}
                  onPress={() => setDraft((current) => setAllowlistModelSelected(current, item.id, !isChecked))}
                  style={styles.modelCheckbox}
                >
                  <Text style={{ color: isDisabled ? colors.muted : colors.text }}>{isChecked ? "☑" : "☐"}</Text>
                  <View style={styles.modelText}>
                    <Text style={{ color: isDisabled ? colors.muted : colors.text }}>{name}</Text>
                    {name !== item.id && <Text style={{ color: colors.muted }}>{item.id}</Text>}
                  </View>
                </Pressable>
                {(item.hasUnknownImageInput || item.hasUnknownPdfInput) && (
                  <View style={styles.inputs}>
                    {item.hasUnknownImageInput && (
                      <LabeledSwitch
                        text={_(msg`mobile.settings.ai.models.image-input`)}
                        accessibilityLabel={_(msg`mobile.settings.ai.models.image-input.label ${name}`)}
                        value={imageInputIds.includes(item.id)}
                        onChange={(isOn) => setImageInputIds((current) => setInputModel(current, item.id, isOn))}
                      />
                    )}
                    {item.hasUnknownPdfInput && (
                      <LabeledSwitch
                        text={_(msg`mobile.settings.ai.models.pdf-input`)}
                        accessibilityLabel={_(msg`mobile.settings.ai.models.pdf-input.label ${name}`)}
                        value={pdfInputIds.includes(item.id)}
                        onChange={(isOn) => setPdfInputIds((current) => setInputModel(current, item.id, isOn))}
                      />
                    )}
                  </View>
                )}
              </View>
            );
          }}
        />
      )}
      <View style={styles.actions}>
        {update.error && (
          <Text accessibilityRole="alert" style={{ color: colors.danger }}>
            {formatAppError(update.error, _).message}
          </Text>
        )}
        <View style={styles.row}>
          <ActionButton label={_(msg`mobile.settings.ai.save`)} isDisabled={update.isPending} onPress={save} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  controls: { padding: 16, gap: 12 },
  message: { padding: 16 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  model: { paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  // WHY: each model stays tall enough to tap.
  modelCheckbox: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12 },
  modelText: { flex: 1 },
  // WHY: the switches line up under the model's name, past its checkbox.
  inputs: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, paddingLeft: 28 },
  actions: { padding: 16, gap: 8 },
  row: { flexDirection: "row" },
});
