import type { Card, Deck } from "@koloda/srs";
import { cardPreviewReducer, cardPreviewReducerDefault } from "@koloda/srs-react/cards";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useReducer } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { CardFields } from "../lesson/card-fields";

export type CardPreviewProps = {
  deckId: Deck["id"];
  cardId: Card["id"];
};

export function CardPreview({ deckId, cardId }: CardPreviewProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { getCardsQuery } = useMobileQueries();
  const cards = useQuery(getCardsQuery({ deckId }));
  const card = cards.data?.find((candidate) => candidate.id === cardId);

  if (cards.error) {
    return <Text style={[styles.message, { color: colors.danger }]}>{_(msg`mobile.cards.error`)}</Text>;
  }
  if (!cards.data) return null;
  // WHY: another device can delete the card while it is open; the list then refreshes without it.
  if (!card) return <Text style={[styles.message, { color: colors.text }]}>{_(msg`mobile.card.missing`)}</Text>;
  return <PreviewedCard card={card} />;
}

type PreviewedCardProps = {
  card: Card;
};

// INVARIANT: the preview keeps its state in its own reducer, not in the lesson atoms, so it grades nothing, saves
// nothing, and never touches a running lesson (CARDS.md §Card Preview).
function PreviewedCard({ card }: PreviewedCardProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { getTemplateQuery } = useMobileQueries();
  const template = useQuery(getTemplateQuery(card.templateId));
  const [{ content }, dispatch] = useReducer(cardPreviewReducer, cardPreviewReducerDefault);

  useEffect(() => {
    dispatch(["cardUpdated", card]);
  }, [card]);

  useEffect(() => {
    if (template.data) dispatch(["templateUpdated", template.data]);
  }, [template.data]);

  if (template.error || template.data === null) {
    return <Text style={[styles.message, { color: colors.danger }]}>{_(msg`mobile.card.no-template`)}</Text>;
  }
  if (!content) return null;

  return (
    <View style={styles.screen}>
      <ScrollView
        style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <CardFields
          content={content}
          onSubmit={() => dispatch(["cardSubmitted"])}
          onChange={(key, value) => dispatch(["cardFormUpdated", { key, value }])}
        />
      </ScrollView>
      {!content.form.isSubmitted && (
        <Pressable
          accessibilityRole="button"
          style={[styles.continue, { borderColor: colors.border, backgroundColor: colors.surface }]}
          onPress={() => dispatch(["cardSubmitted"])}
        >
          <Text style={[styles.label, { color: colors.text }]}>{_(msg`mobile.lesson.continue`)}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  message: { padding: 16 },
  screen: { flex: 1, padding: 16, gap: 16 },
  card: { flex: 1, borderWidth: 1, borderRadius: 16 },
  content: { flexGrow: 1 },
  continue: { alignItems: "center", paddingVertical: 14, borderWidth: 1, borderRadius: 10 },
  label: { fontSize: 16, fontWeight: "600" },
});
