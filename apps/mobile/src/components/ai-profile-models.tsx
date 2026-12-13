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
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { refreshAIProfiles } from "./ai-profile-fields";
import { FormHeaderActions } from "./form-header-actions";
import { SegmentedChoice } from "./segmented-choice";
import {
  SettingsCheckRow,
  SettingsControl,
  SettingsLinkRow,
  SettingsSection,
  SettingsSwitchRow,
} from "./settings-section";
import { useCloseAfterSave } from "./use-close-after-save";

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
  const [initial] = useState(() => ({
    draft: createAllowlistDraft(profile.whitelistModelIds),
    imageInputIds: profile.imageInputModelIds ?? [],
    pdfInputIds: profile.pdfInputModelIds ?? [],
  }));
  const [draft, setDraft] = useState<AllowlistDraft>(initial.draft);
  const [imageInputIds, setImageInputIds] = useState(initial.imageInputIds);
  const [pdfInputIds, setPdfInputIds] = useState(initial.pdfInputIds);
  const { isClosing, closeAfterSave } = useCloseAfterSave(onSaved);
  const isDirty = JSON.stringify({ draft, imageInputIds, pdfInputIds }) !== JSON.stringify(initial);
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
      { onSuccess: closeAfterSave },
    );

  const modeLabel = _(msg`mobile.settings.ai.models.mode`);
  const separator = (
    <View style={{ backgroundColor: colors.surface }}>
      <View style={[styles.separator, { backgroundColor: colors.border }]} />
    </View>
  );

  return (
    <View style={styles.screen}>
      <FlatList
        data={models?.isLoading || models?.isError ? [] : rows}
        keyExtractor={(row) => row.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.header}>
            {update.error && (
              <Text accessibilityRole="alert" style={{ color: colors.danger }}>
                {formatAppError(update.error, _).message}
              </Text>
            )}
            <SettingsControl title={modeLabel}>
              <SegmentedChoice
                label={modeLabel}
                choices={[
                  { value: "all", label: _(msg`mobile.settings.ai.models.mode.all`) },
                  { value: "selected", label: _(msg`mobile.settings.ai.models.mode.selected`) },
                ]}
                value={draft.mode}
                onChange={(mode) => setDraft((current) => setAllowlistMode(current, mode as AllowlistDraft["mode"]))}
              />
            </SettingsControl>
            <TextInput
              accessibilityLabel={_(msg`mobile.settings.ai.models.search`)}
              placeholder={_(msg`mobile.settings.ai.models.search`)}
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              value={search}
              onChangeText={setSearch}
              style={[styles.search, { color: colors.text, backgroundColor: colors.surface }]}
            />
          </View>
        }
        ListEmptyComponent={
          models?.isLoading ? (
            <ActivityIndicator accessibilityLabel={_(msg`mobile.settings.ai.models.loading`)} color={colors.muted} />
          ) : models?.isError ? (
            <SettingsSection
              footer={
                <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
                  {_(msg`mobile.settings.ai.models.error`)}
                </Text>
              }
            >
              <SettingsLinkRow label={_(msg`mobile.settings.ai.models.retry`)} isAction onPress={models.refetch} />
            </SettingsSection>
          ) : (
            <Text style={[styles.message, { color: colors.muted }]}>{_(msg`mobile.settings.ai.models.empty`)}</Text>
          )
        }
        ItemSeparatorComponent={() => separator}
        renderItem={({ item, index }) => {
          const isChecked = isSettingsModelRowSelected(draft, item.id);
          const { name } = item;
          return (
            // WHY: the rows draw one rounded group, as a section does; a FlatList keeps a long model list fast.
            <View
              style={[
                { backgroundColor: colors.surface },
                index === 0 && styles.first,
                index === rows.length - 1 && styles.last,
              ]}
            >
              <SettingsCheckRow
                label={name}
                subtitle={name !== item.id ? item.id : undefined}
                isChecked={isChecked}
                isDisabled={draft.mode === "all"}
                onPress={() => setDraft((current) => setAllowlistModelSelected(current, item.id, !isChecked))}
              />
              {item.hasUnknownImageInput && (
                <>
                  {separator}
                  <SettingsSwitchRow
                    label={_(msg`mobile.settings.ai.models.image-input`)}
                    accessibilityLabel={_(msg`mobile.settings.ai.models.image-input.label ${name}`)}
                    value={imageInputIds.includes(item.id)}
                    onChange={(isOn) => setImageInputIds((current) => setInputModel(current, item.id, isOn))}
                  />
                </>
              )}
              {item.hasUnknownPdfInput && (
                <>
                  {separator}
                  <SettingsSwitchRow
                    label={_(msg`mobile.settings.ai.models.pdf-input`)}
                    accessibilityLabel={_(msg`mobile.settings.ai.models.pdf-input.label ${name}`)}
                    value={pdfInputIds.includes(item.id)}
                    onChange={(isOn) => setPdfInputIds((current) => setInputModel(current, item.id, isOn))}
                  />
                </>
              )}
            </View>
          );
        }}
      />
      <FormHeaderActions
        saveLabel={_(msg`mobile.settings.ai.save`)}
        isDirty={isDirty && !isClosing}
        isSubmitting={update.isPending}
        onSave={save}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16 },
  header: { gap: 24, paddingBottom: 24 },
  message: { paddingHorizontal: 16 },
  error: { fontSize: 13 },
  search: { minHeight: 36, borderRadius: 10, paddingHorizontal: 12, fontSize: 17 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  first: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  last: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
});
