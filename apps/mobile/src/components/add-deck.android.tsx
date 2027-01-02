import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { FieldErrors } from "../parts/field-errors";
import { TextField } from "../parts/text-field";
import type { AddDeckProps } from "./add-deck";
import { AlgorithmChoice, TemplateChoice } from "./deck-choices";
import { HeaderButton } from "./header-button";
import { useAddDeckForm, useNewDeckValues } from "./use-add-deck-form";
import type { UseAddDeckFormOptions } from "./use-add-deck-form";
import { useHeaderScroll } from "./use-header-scroll";

export function AddDeck({ onAdded }: AddDeckProps) {
  const { _ } = useLingui();
  const { danger } = useAppColors();
  const { values, error } = useNewDeckValues();

  if (error) {
    return <Text style={[styles.message, { color: danger }]}>{_(msg`mobile.settings.learning.error`)}</Text>;
  }
  if (!values) return null;
  return <AddDeckForm values={values} onAdded={onAdded} />;
}

function AddDeckForm({ values, onAdded }: UseAddDeckFormOptions) {
  const { _ } = useLingui();
  const { form, errors } = useAddDeckForm({ values, onAdded });
  const onScroll = useHeaderScroll();

  return (
    <>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <HeaderButton
            label={_(msg`mobile.decks.add-short`)}
            isDisabled={isSubmitting}
            onPress={() => void form.handleSubmit()}
          />
        )}
      </form.Subscribe>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" onScroll={onScroll}>
        <form.Field name="title">
          {(field) => (
            <TextField
              label={_(msg`mobile.decks.deck-title`)}
              autoFocus
              value={field.state.value}
              errors={errors.title}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <View style={styles.field}>
          <form.Field name="algorithmId">
            {(field) => <AlgorithmChoice value={field.state.value} onChange={field.handleChange} />}
          </form.Field>
          <FieldErrors errors={errors.algorithmId} />
        </View>
        <View style={styles.field}>
          <form.Field name="templateId">
            {(field) => <TemplateChoice value={field.state.value} onChange={field.handleChange} />}
          </form.Field>
          <FieldErrors errors={errors.templateId} />
        </View>
        <FieldErrors errors={errors.form} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  message: { padding: 16 },
  content: { padding: 16, gap: 20 },
  field: { gap: 6 },
});
