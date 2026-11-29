import { filterProfileModelsForPicker } from "@koloda/ai-react/profiles";
import { useAssistantProfileSelection } from "@koloda/assistant-react/engine";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { ActivityIndicator, ScrollView, StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";
import { ChoiceGroup } from "./choice-group";

// WHY: a choice needs a non-empty value, so the provider's default level gets a key of its own; it maps to "" both
// ways, and "" clears the stored level so the run sends none (AI-PROVIDERS.md §Reasoning Effort).
const PROVIDER_DEFAULT = "__provider-default__";

export function ModelPicker() {
  const { _ } = useLingui();
  const colors = useAppColors();
  const selection = useAssistantProfileSelection();
  const profile = selection.profiles.find((candidate) => candidate.id === selection.profileId);
  const models = filterProfileModelsForPicker({
    models: selection.models,
    whitelistModelIds: profile?.whitelistModelIds,
    selectedModelId: selection.modelId,
  });
  const reasoning = selection.modelParameters.find((parameter) => parameter.type === "reasoning_effort");

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <ChoiceGroup
        label={_(msg`mobile.assistant.model.profile`)}
        choices={selection.profiles.map(({ id, title }) => ({
          value: id,
          label: title || _(msg`mobile.settings.ai.untitled`),
        }))}
        value={selection.profileId}
        onChange={(profileId) => selection.handleModelProfileChange({ profileId, modelId: "" })}
      />
      {selection.isModelsLoading ? (
        <ActivityIndicator color={colors.muted} />
      ) : selection.isModelsError ? (
        <Text style={{ color: colors.danger }}>{_(msg`mobile.assistant.model.error`)}</Text>
      ) : models.length === 0 ? (
        <Text style={{ color: colors.muted }}>{_(msg`mobile.assistant.model.none`)}</Text>
      ) : (
        <ChoiceGroup
          label={_(msg`mobile.assistant.model.model`)}
          choices={models.map(({ id, name }) => ({ value: id, label: name }))}
          value={selection.modelId}
          onChange={(modelId) => selection.handleModelProfileChange({ profileId: selection.profileId, modelId })}
        />
      )}
      {reasoning && (
        <ChoiceGroup
          label={_(msg`mobile.assistant.model.reasoning`)}
          choices={[
            ...(reasoning.hasDefault
              ? []
              : [{ value: PROVIDER_DEFAULT, label: _(msg`mobile.assistant.model.default`) }]),
            ...reasoning.levels.map(({ effort }) => ({ value: effort, label: effort })),
          ]}
          value={!reasoning.hasDefault && reasoning.value === "" ? PROVIDER_DEFAULT : reasoning.value}
          onChange={(value) =>
            selection.handleModelParameterChange("reasoning_effort", value === PROVIDER_DEFAULT ? "" : value)
          }
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 20 },
});
