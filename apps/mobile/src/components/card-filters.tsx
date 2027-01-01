import type { Card, Deck, Template } from "@koloda/srs";
import {
  CARD_STATES,
  cardLayoutChoices,
  cardMatchesDueFilter,
  getCardsTableContentColumns,
} from "@koloda/srs-react/cards";
import type { CardDueFilter } from "@koloda/srs-react/cards";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { atom, useAtom } from "jotai";
import { useCallback } from "react";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { ActionButton } from "./action-button";
import { ChoiceGroup } from "./choice-group";
import type { CardSort, CardSortKey } from "./sort-cards";

export type CardFilters = {
  states: Card["state"][];
  due: CardDueFilter;
  suspended: boolean[];
  templateIds: Template["id"][];
  layoutIds: Card["layoutId"][];
  sort: CardSort | null;
};

export const NO_CARD_FILTERS: CardFilters = {
  states: [],
  due: { isOverdue: false, isNotDue: false },
  suspended: [],
  templateIds: [],
  layoutIds: [],
  sort: null,
};

// INVARIANT: keyed by deck, so the deck's cards and its filter screen, two routes, share one deck's filters and sort.
// The deck's cards route clears its entry when it unmounts, so the filters last only while the deck stays open.
const cardFiltersAtom = atom<Record<Deck["id"], CardFilters>>({});

export function useCardFilters(deckId: Deck["id"]) {
  const [all, setAll] = useAtom(cardFiltersAtom);
  const filters = all[deckId] ?? NO_CARD_FILTERS;
  const setFilters = useCallback(
    (next: CardFilters | null) =>
      setAll((previous) => {
        const { [deckId]: _removed, ...rest } = previous;
        return next ? { ...rest, [deckId]: next } : rest;
      }),
    [deckId, setAll],
  );
  return [filters, setFilters] as const;
}

export function countCardFilters({ states, due, suspended, templateIds, layoutIds, sort }: CardFilters): number {
  return (
    states.length +
    Number(due.isOverdue) +
    Number(due.isNotDue) +
    suspended.length +
    templateIds.length +
    layoutIds.length +
    Number(sort !== null)
  );
}

// INVARIANT: within a group any chosen value matches, and a group with none chosen lets every card through.
export function cardMatchesFilters(
  card: Card,
  { states, due, suspended, templateIds, layoutIds }: CardFilters,
  now: Date,
): boolean {
  return (
    (states.length === 0 || states.includes(card.state)) &&
    cardMatchesDueFilter(card.dueAt, due, now) &&
    (suspended.length === 0 || suspended.includes(card.isSuspended)) &&
    (templateIds.length === 0 || templateIds.includes(card.templateId)) &&
    (layoutIds.length === 0 || layoutIds.includes(card.layoutId))
  );
}

export type CardFiltersScreenProps = {
  deckId: Deck["id"];
};

export function CardFiltersScreen({ deckId }: CardFiltersScreenProps) {
  const { _ } = useLingui();
  const { getCardsQuery, getTemplateQuery } = useMobileQueries();
  const [filters, setFilters] = useCardFilters(deckId);
  const cards = useQuery(getCardsQuery({ deckId }));
  const templateIds = [...new Set(cards.data?.map((card) => card.templateId))];
  const templates = useQueries({ queries: templateIds.map((id) => getTemplateQuery(id)) }).flatMap(({ data }) =>
    data ? [data] : [],
  );
  const layoutChoices = cardLayoutChoices(templates);
  const sortChoices: { value: string; label: string; key: CardSortKey | null }[] = [
    { value: "", label: _(msg`mobile.cards.sort.default`), key: null },
    ...getCardsTableContentColumns(templates).map(({ index, header }) => ({
      value: `field:${index}`,
      label: header,
      key: { by: "field", index } as const,
    })),
    { value: "state", label: _(msg`mobile.cards.sort.state`), key: { by: "state" } },
    { value: "dueAt", label: _(msg`mobile.cards.sort.due-at`), key: { by: "dueAt" } },
    { value: "createdAt", label: _(msg`mobile.cards.sort.created-at`), key: { by: "createdAt" } },
    { value: "updatedAt", label: _(msg`mobile.cards.sort.updated-at`), key: { by: "updatedAt" } },
  ];
  const sortValue = (sort: CardSort | null) => (!sort ? "" : sort.by === "field" ? `field:${sort.index}` : sort.by);
  const setSortKey = (value: string) => {
    const key = sortChoices.find((choice) => choice.value === value)?.key ?? null;
    setFilters({ ...filters, sort: key && { ...key, isDescending: filters.sort?.isDescending ?? false } });
  };
  const toggle = <T,>(values: T[], value: T) =>
    values.includes(value) ? values.filter((candidate) => candidate !== value) : [...values, value];

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <ChoiceGroup
        label={_(msg`mobile.cards.sort`)}
        choices={sortChoices}
        value={sortValue(filters.sort)}
        onChange={setSortKey}
      />
      {filters.sort && (
        <ChoiceGroup
          label={_(msg`mobile.cards.sort.direction`)}
          choices={[
            { value: "ascending", label: _(msg`mobile.cards.sort.ascending`) },
            { value: "descending", label: _(msg`mobile.cards.sort.descending`) },
          ]}
          value={filters.sort.isDescending ? "descending" : "ascending"}
          onChange={(value) =>
            filters.sort && setFilters({ ...filters, sort: { ...filters.sort, isDescending: value === "descending" } })
          }
        />
      )}
      <Group title={_(msg`mobile.cards.filters.state`)}>
        {CARD_STATES.map(({ t }, state) => (
          <Choice
            key={state}
            label={_(t)}
            isChecked={filters.states.includes(state)}
            onPress={() => setFilters({ ...filters, states: toggle(filters.states, state) })}
          />
        ))}
      </Group>
      <Group title={_(msg`mobile.cards.filters.due`)}>
        <Choice
          label={_(msg`mobile.cards.filters.overdue`)}
          isChecked={filters.due.isOverdue}
          onPress={() => setFilters({ ...filters, due: { ...filters.due, isOverdue: !filters.due.isOverdue } })}
        />
        <Choice
          label={_(msg`mobile.cards.filters.not-due`)}
          isChecked={filters.due.isNotDue}
          onPress={() => setFilters({ ...filters, due: { ...filters.due, isNotDue: !filters.due.isNotDue } })}
        />
      </Group>
      <Group title={_(msg`mobile.cards.filters.suspended`)}>
        <Choice
          label={_(msg`mobile.cards.filters.is-suspended`)}
          isChecked={filters.suspended.includes(true)}
          onPress={() => setFilters({ ...filters, suspended: toggle(filters.suspended, true) })}
        />
        <Choice
          label={_(msg`mobile.cards.filters.not-suspended`)}
          isChecked={filters.suspended.includes(false)}
          onPress={() => setFilters({ ...filters, suspended: toggle(filters.suspended, false) })}
        />
      </Group>
      {/* INVARIANT: the template filter shows only when the deck's cards use more than one (CARDS-TABLE.md §Filters). */}
      {templates.length > 1 && (
        <Group title={_(msg`mobile.cards.filters.template`)}>
          {templates.map((template) => (
            <Choice
              key={template.id}
              label={template.title}
              isChecked={filters.templateIds.includes(template.id)}
              onPress={() => setFilters({ ...filters, templateIds: toggle(filters.templateIds, template.id) })}
            />
          ))}
        </Group>
      )}
      {/* INVARIANT: the layout filter shows only when one of the cards' templates has several layouts or a cloze one
      (CARDS-TABLE.md §Filters). */}
      {layoutChoices.length > 0 && (
        <Group title={_(msg`mobile.cards.filters.layout`)}>
          {layoutChoices.map((layout) => (
            <Choice
              key={layout.id}
              label={layout.label}
              isChecked={filters.layoutIds.includes(layout.id)}
              onPress={() => setFilters({ ...filters, layoutIds: toggle(filters.layoutIds, layout.id) })}
            />
          ))}
        </Group>
      )}
      <View style={styles.reset}>
        <ActionButton
          label={_(msg`mobile.cards.filters.reset`)}
          isDisabled={countCardFilters(filters) === 0}
          onPress={() => setFilters(null)}
        />
      </View>
    </ScrollView>
  );
}

type GroupProps = {
  title: string;
  children: ReactNode;
};

function Group({ title, children }: GroupProps) {
  const colors = useAppColors();

  return (
    <View accessibilityLabel={title} style={styles.group}>
      <Text style={[styles.title, { color: colors.muted }]}>{title}</Text>
      <View style={styles.choices}>{children}</View>
    </View>
  );
}

type ChoiceProps = {
  label: string;
  isChecked: boolean;
  onPress: () => void;
};

function Choice({ label, isChecked, onPress }: ChoiceProps) {
  const colors = useAppColors();

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isChecked }}
      onPress={onPress}
      style={[
        styles.choice,
        {
          borderColor: isChecked ? colors.link : colors.border,
          backgroundColor: isChecked ? colors.codeBackground : colors.surface,
        },
      ]}
    >
      <Text style={{ color: colors.text }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 20 },
  group: { gap: 8 },
  title: { fontSize: 13 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  // WHY: each choice stays tall enough to tap.
  choice: { minHeight: 44, paddingHorizontal: 14, justifyContent: "center", borderWidth: 1, borderRadius: 10 },
  reset: { flexDirection: "row" },
});
