import type { Mention, MentionKind } from "@koloda/ai";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import type { TextInputProps, TextInputSelectionChangeEvent } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import {
  applyPromptEdit,
  findMentionQuery,
  matchMentions,
  pickPromptMention,
  toPromptDisplay,
} from "./prompt-mentions";
import type { PromptSelection } from "./prompt-mentions";

const MENTION_KIND_LABELS: Record<MentionKind, MessageDescriptor> = {
  deck: msg`mobile.assistant.mention.deck`,
  template: msg`mobile.assistant.mention.template`,
  algorithm: msg`mobile.assistant.mention.algorithm`,
};

export function useMentionables(): Mention[] {
  const { getDecksQuery, getTemplatesQuery, getAlgorithmsQuery } = useMobileQueries();
  const { data: decks } = useQuery(getDecksQuery());
  const { data: templates } = useQuery(getTemplatesQuery());
  const { data: algorithms } = useQuery(getAlgorithmsQuery());
  return useMemo(
    () => [
      ...(decks ?? []).map(({ id, title }) => ({ kind: "deck" as const, id, title })),
      ...(templates ?? []).map(({ id, title }) => ({ kind: "template" as const, id, title })),
      ...(algorithms ?? []).map(({ id, title }) => ({ kind: "algorithm" as const, id, title })),
    ],
    [decks, templates, algorithms],
  );
}

type MentionPromptOptions = { value: string; onChange: (value: string) => void; mentions: Mention[] };

/** The prompt field's props, which show each mention as `@Title`, and the mentions the typed `@` matches. */
export function useMentionPrompt({ value, onChange, mentions }: MentionPromptOptions) {
  const { i18n } = useLingui();
  const colors = useAppColors();
  const display = toPromptDisplay(value);
  // WHY: the caret the field last reported; when the prompt is set from outside the field (revert, restore, submit),
  // the edit rules clamp a caret left past its end.
  const [selection, setSelection] = useState<PromptSelection>(() => ({
    start: display.text.length,
    end: display.text.length,
  }));
  // WHY: the field places its caret itself while it shows what was typed; it is told where only when the shown text
  // differs from what was typed (a mention removed or picked), and only until it next reports its caret, since
  // React Native re-applies a `selection` prop whenever the caret differs from it.
  const [placedCaret, setPlacedCaret] = useState<PromptSelection | null>(null);

  const emit = (markup: string, caret: number, isPlaced: boolean) => {
    setSelection({ start: caret, end: caret });
    if (isPlaced) setPlacedCaret({ start: caret, end: caret });
    onChange(markup);
  };

  const query = findMentionQuery(display, selection);
  const matches = query ? matchMentions(mentions, query.query, i18n.locale) : [];

  const onChangeText = (nextText: string) => {
    const { markup, caret } = applyPromptEdit(value, nextText, selection);
    emit(markup, caret, toPromptDisplay(markup).text !== nextText);
  };

  const onSelectionChange = (event: TextInputSelectionChangeEvent) => {
    setSelection(event.nativeEvent.selection);
    setPlacedCaret(null);
  };

  const pick = (mention: Mention) => {
    if (!query) return;
    const { markup, caret } = pickPromptMention(value, query, selection.start, mention);
    emit(markup, caret, true);
  };

  const inputProps = {
    onChangeText,
    onSelectionChange,
    ...(placedCaret ? { selection: placedCaret } : {}),
    children: display.segments.map(({ start, end, mention }) => (
      <Text key={start} style={mention ? { color: colors.link } : undefined}>
        {display.text.slice(start, end)}
      </Text>
    )),
  } satisfies TextInputProps;

  return { inputProps, matches, pick };
}

export type MentionListProps = { matches: Mention[]; onPick: (mention: Mention) => void };

export function MentionList({ matches, onPick }: MentionListProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  if (matches.length === 0) return null;
  return (
    <ScrollView
      accessibilityRole="menu"
      keyboardShouldPersistTaps="always"
      style={[styles.list, { borderColor: colors.border, backgroundColor: colors.surface }]}
    >
      {matches.map((mention) => {
        const { title } = mention;
        const kind = _(MENTION_KIND_LABELS[mention.kind]);
        return (
          <Pressable
            key={`${mention.kind}:${mention.id}`}
            accessibilityRole="menuitem"
            accessibilityLabel={_(msg`mobile.assistant.mention.label ${title} ${kind}`)}
            onPress={() => onPick(mention)}
            style={styles.row}
          >
            <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
              {title}
            </Text>
            <Text style={{ color: colors.muted }}>{kind}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: { maxHeight: 220, borderTopWidth: StyleSheet.hairlineWidth },
  // WHY: each row stays tall enough to tap.
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  title: { flex: 1 },
});
