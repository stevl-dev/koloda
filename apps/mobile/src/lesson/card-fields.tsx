import { DEFAULT_LEARNING_SETTINGS } from "@koloda/app";
import { getClozeMarkdown, getClozeSegments, getLessonLayoutItems } from "@koloda/srs";
import { isLessonLayoutItemShown } from "@koloda/srs-react/lesson-state";
import type { LessonContent } from "@koloda/srs-react/lesson-state";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { Keyboard, Pressable, StyleSheet, Text } from "react-native";
import { CardMarkdown } from "../cards/card-markdown";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { TypedAnswer } from "./typed-answer";

export type CardFieldsProps = {
  content: LessonContent;
  onSubmit: () => void;
  onChange: (key: string, value: string) => void;
};

// INVARIANT: a lesson and a card preview both render a card's fields through this, so they show it one way
// (CARDS.md §Card Preview).
export function CardFields({ content, onSubmit, onChange }: CardFieldsProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { getSettingsQuery } = useMobileQueries();
  const { data: learningSettings } = useQuery(getSettingsQuery("learning"));
  const typedAnswer = { ...DEFAULT_LEARNING_SETTINGS.typedAnswer, ...learningSettings?.content.typedAnswer };
  const { card, template, form } = content;
  const isRevealed = form.isSubmitted;
  const hasTypedAnswer = form.firstInputFieldId !== undefined;

  return (
    // WHY: on a card with a typed answer, a tap beside the input only closes the keyboard, so it cannot
    // reveal the answer before the user is done typing.
    <Pressable
      style={styles.fields}
      onPress={hasTypedAnswer ? Keyboard.dismiss : onSubmit}
      accessibilityLabel={hasTypedAnswer ? undefined : _(msg`mobile.lesson.card`)}
    >
      {getLessonLayoutItems(template, card).map((item) => {
        const { field, operation } = item;
        if (!field || !isLessonLayoutItemShown(item, card)) return null;
        const text = card.content[field.id]?.text ?? "";
        if (operation === "cloze") {
          const side = isRevealed ? "back" : "front";
          if (field.type === "markdown") {
            return <CardMarkdown key={field.id} text={getClozeMarkdown(text, card.clozeNumber, side)} />;
          }
          return (
            <Text key={field.id} style={[styles.text, { color: colors.text }]}>
              {getClozeSegments(text, card.clozeNumber, side).map((segment, i) =>
                segment.isDeletion ? (
                  <Text key={i} style={[styles.cloze, { color: colors.link }]}>
                    {segment.text}
                  </Text>
                ) : (
                  segment.text
                ),
              )}
            </Text>
          );
        }
        // WHY: a markdown field has no typing input, so "type" on it reveals, as on desktop.
        if (operation === "type" && field.type === "text") {
          return (
            <TypedAnswer
              key={field.id}
              fieldTitle={field.title}
              value={text}
              userValue={form.data[field.id] ?? ""}
              options={typedAnswer}
              isSubmitted={isRevealed}
              isFirstInput={field.id === form.firstInputFieldId}
              onChange={(value) => onChange(field.id, value)}
              onSubmit={onSubmit}
            />
          );
        }
        if (operation !== "display" && !isRevealed) return null;
        // WHY: only a markdown field is formatted; a text field shows as written (LESSON-SESSION.md §Field Operations).
        if (field.type === "markdown") return <CardMarkdown key={field.id} text={text} />;
        return (
          <Text key={field.id} style={[styles.text, { color: colors.text }]}>
            {text}
          </Text>
        );
      })}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fields: { flexGrow: 1, padding: 20, gap: 16 },
  text: { fontSize: 16, lineHeight: 24 },
  cloze: { fontWeight: "700" },
});
