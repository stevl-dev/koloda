import type { Deck } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useAppColors } from "../colors";
import { ActionButton } from "./action-button";
import { AlgorithmChoice, TemplateChoice } from "./deck-choices";
import { useAddDeckForm, useNewDeckValues } from "./use-add-deck-form";
import type { AddDeckErrors, UseAddDeckFormOptions } from "./use-add-deck-form";

export type AddDeckProps = {
  onAdded: (deck: Deck) => void;
};

export function AddDeck({ onAdded }: AddDeckProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { values, error } = useNewDeckValues();

  if (error) {
    return <Text style={[styles.message, { color: colors.danger }]}>{_(msg`mobile.settings.learning.error`)}</Text>;
  }
  if (!values) return null;
  return <AddDeckForm values={values} onAdded={onAdded} />;
}

function AddDeckForm({ values, onAdded }: UseAddDeckFormOptions) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { form, errors } = useAddDeckForm({ values, onAdded });

  const errorText = (key: keyof AddDeckErrors) =>
    errors[key]?.map((message) => (
      <Text key={message} accessibilityRole="alert" style={{ color: colors.danger }}>
        {message}
      </Text>
    ));

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.field}>
          <Text style={{ color: colors.muted }}>{_(msg`mobile.decks.deck-title`)}</Text>
          <form.Field name="title">
            {(field) => (
              <TextInput
                accessibilityLabel={_(msg`mobile.decks.deck-title`)}
                autoFocus
                value={field.state.value}
                onChangeText={field.handleChange}
                style={[
                  styles.input,
                  { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface },
                ]}
              />
            )}
          </form.Field>
          {errorText("title")}
        </View>
        <View style={styles.field}>
          <form.Field name="algorithmId">
            {(field) => <AlgorithmChoice value={field.state.value} onChange={field.handleChange} />}
          </form.Field>
          {errorText("algorithmId")}
        </View>
        <View style={styles.field}>
          <form.Field name="templateId">
            {(field) => <TemplateChoice value={field.state.value} onChange={field.handleChange} />}
          </form.Field>
          {errorText("templateId")}
        </View>
      </ScrollView>
      <View style={styles.actions}>
        {errorText("form")}
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <ActionButton
              label={_(msg`mobile.decks.add`)}
              isDisabled={isSubmitting}
              onPress={() => void form.handleSubmit()}
            />
          )}
        </form.Subscribe>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  message: { padding: 16 },
  content: { padding: 16, gap: 20 },
  field: { gap: 6 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  actions: { padding: 16, gap: 8 },
});
