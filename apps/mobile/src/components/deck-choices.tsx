import type { Algorithm, Template } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { ChoiceGroup } from "./choice-group";
import { MenuPicker } from "./menu-picker";
import { SettingsRow } from "./settings-section";

function useAlgorithmChoices() {
  const { getAlgorithmsQuery } = useMobileQueries();
  const { data, error } = useQuery(getAlgorithmsQuery());
  return { choices: data?.map(({ id, title }) => ({ value: id, label: title })) ?? [], error };
}

function useTemplateChoices() {
  const { getTemplatesQuery } = useMobileQueries();
  const { data, error } = useQuery(getTemplatesQuery());
  return { choices: data?.map(({ id, title }) => ({ value: id, label: title })) ?? [], error };
}

export type AlgorithmChoiceProps = {
  value: Algorithm["id"];
  onChange: (id: Algorithm["id"]) => void;
};

export function AlgorithmChoice({ value, onChange }: AlgorithmChoiceProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { choices, error } = useAlgorithmChoices();

  if (error)
    return <Text style={[styles.error, { color: colors.danger }]}>{_(msg`mobile.decks.algorithms-error`)}</Text>;
  return <ChoiceGroup label={_(msg`mobile.decks.algorithm`)} choices={choices} value={value} onChange={onChange} />;
}

export function AlgorithmMenuRow({ value, onChange }: AlgorithmChoiceProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { choices, error } = useAlgorithmChoices();
  const label = _(msg`mobile.decks.algorithm`);

  return (
    <SettingsRow label={label}>
      {error ? (
        <Text style={[styles.error, { color: colors.danger }]}>{_(msg`mobile.decks.algorithms-error`)}</Text>
      ) : (
        <MenuPicker label={label} choices={choices} value={value} onChange={onChange} />
      )}
    </SettingsRow>
  );
}

export type TemplateChoiceProps = {
  value: Template["id"];
  onChange: (id: Template["id"]) => void;
};

export function TemplateChoice({ value, onChange }: TemplateChoiceProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { choices, error } = useTemplateChoices();

  if (error)
    return <Text style={[styles.error, { color: colors.danger }]}>{_(msg`mobile.decks.templates-error`)}</Text>;
  return <ChoiceGroup label={_(msg`mobile.decks.template`)} choices={choices} value={value} onChange={onChange} />;
}

export function TemplateMenuRow({ value, onChange }: TemplateChoiceProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { choices, error } = useTemplateChoices();
  const label = _(msg`mobile.decks.template`);

  return (
    <SettingsRow label={label}>
      {error ? (
        <Text style={[styles.error, { color: colors.danger }]}>{_(msg`mobile.decks.templates-error`)}</Text>
      ) : (
        <MenuPicker label={label} choices={choices} value={value} onChange={onChange} />
      )}
    </SettingsRow>
  );
}

const styles = StyleSheet.create({
  error: { fontSize: 13 },
});
