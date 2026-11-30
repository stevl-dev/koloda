import type { GeneratedCard } from "@koloda/ai";
import { useAddProposedCards, useUnavailableWriteTarget } from "@koloda/assistant-react/engine";
import type { AssistantRun } from "@koloda/assistant-react/engine";
import type { TemplateFields } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";

export type ProposedCardsProps = {
  run: AssistantRun;
};

export function ProposedCards({ run }: ProposedCardsProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const deckId = run.writeTargetDeckId ?? null;
  const templateId = run.writeTargetTemplateId;
  const unavailableTarget = useUnavailableWriteTarget(deckId, templateId);
  const { isAdding, addCards } = useAddProposedCards({ runId: run.id, cards: run.cards, deckId, templateId });
  // INVARIANT: the selection is kept as the cards the user deselected, so every card starts selected, including the
  // cards a later proposal appends and the new cards of a retried run (ASSISTANT-CARD-GENERATION.md §Card Selection).
  const [deselected, setDeselected] = useState<ReadonlySet<GeneratedCard>>(new Set());

  const { templateFields } = run;
  if (!templateFields || run.cards.length === 0) return null;

  const isSelectionEnabled = unavailableTarget === undefined;
  const idleIndices = run.cards.flatMap((_card, index) =>
    (run.cardStatuses[index] ?? "idle") === "idle" ? [index] : [],
  );
  const selectedIndices = idleIndices.filter((index) => !deselected.has(run.cards[index]));
  const isAllSelected = selectedIndices.length === idleIndices.length;
  const canAdd =
    run.status !== "streaming" &&
    !isAdding &&
    selectedIndices.length > 0 &&
    deckId !== null &&
    templateId !== undefined;

  const toggle = (card: GeneratedCard) => {
    const next = new Set(deselected);
    if (next.has(card)) next.delete(card);
    else next.add(card);
    setDeselected(next);
  };
  const toggleAll = () =>
    setDeselected(isAllSelected ? new Set(idleIndices.map((index) => run.cards[index])) : new Set());
  const add = async () => {
    if (await addCards(selectedIndices)) setDeselected(new Set(run.cards));
  };

  return (
    <View style={styles.cards}>
      {isSelectionEnabled && idleIndices.length > 0 && (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={_(msg`mobile.assistant.cards.select-all`)}
          accessibilityState={{ checked: isAllSelected ? true : selectedIndices.length > 0 ? "mixed" : false }}
          onPress={toggleAll}
          style={styles.check}
        >
          <Text style={{ color: colors.text }}>
            {isAllSelected ? "☑" : selectedIndices.length > 0 ? "⊟" : "☐"} {_(msg`mobile.assistant.cards.select-all`)}
          </Text>
        </Pressable>
      )}
      {run.cards.map((card, index) => (
        <ProposedCard
          key={index}
          card={card}
          number={index + 1}
          templateFields={templateFields}
          status={run.cardStatuses[index] ?? "idle"}
          isSelected={isSelectionEnabled ? !deselected.has(card) : undefined}
          onToggle={() => toggle(card)}
        />
      ))}
      {unavailableTarget ? (
        <Text style={{ color: colors.muted }}>
          {unavailableTarget === "deck"
            ? _(msg`mobile.assistant.cards.deck-unavailable`)
            : _(msg`mobile.assistant.cards.template-unavailable`)}
        </Text>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !canAdd }}
          disabled={!canAdd}
          onPress={() => void add()}
          style={styles.add}
        >
          <Text style={{ color: canAdd ? colors.link : colors.muted }}>{_(msg`mobile.assistant.cards.add`)}</Text>
        </Pressable>
      )}
    </View>
  );
}

type ProposedCardProps = {
  card: GeneratedCard;
  number: number;
  templateFields: TemplateFields;
  status: AssistantRun["cardStatuses"][number];
  /** Undefined when the cards cannot be added, so they show without a checkbox. */
  isSelected: boolean | undefined;
  onToggle: () => void;
};

function ProposedCard({ card, number, templateFields, status, isSelected, onToggle }: ProposedCardProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const statusLabels = {
    pending: _(msg`mobile.assistant.cards.status.pending`),
    success: _(msg`mobile.assistant.cards.status.success`),
    error: _(msg`mobile.assistant.cards.status.error`),
  };
  const fields = templateFields.map((field) => (
    <View key={field.id}>
      <Text style={[styles.fieldTitle, { color: colors.muted }]}>{field.title}</Text>
      <Text style={{ color: colors.text }}>{card.content[field.id]?.text ?? ""}</Text>
    </View>
  ));

  if (status !== "idle" || isSelected === undefined) {
    return (
      <View style={[styles.card, { borderColor: colors.border }]}>
        {status !== "idle" && (
          <Text style={{ color: status === "error" ? colors.danger : colors.muted }}>{statusLabels[status]}</Text>
        )}
        {fields}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={_(msg`mobile.assistant.cards.card ${number}`)}
      accessibilityState={{ checked: isSelected }}
      onPress={onToggle}
      style={[styles.card, styles.selectable, { borderColor: colors.border }]}
    >
      <Text style={{ color: colors.text }}>{isSelected ? "☑" : "☐"}</Text>
      <View style={styles.fields}>{fields}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cards: { gap: 8 },
  // WHY: each control stays tall enough to tap.
  check: { minHeight: 44, justifyContent: "center" },
  add: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 12, gap: 6 },
  selectable: { flexDirection: "row", gap: 12 },
  fields: { flex: 1, gap: 6 },
  fieldTitle: { fontSize: 12 },
});
