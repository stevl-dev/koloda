import { formatAppError } from "@koloda/app";
import { useTimestampFormatter, useWriteMutation } from "@koloda/core-react";
import { getAttachmentKind, splitAttachmentMarks } from "@koloda/srs";
import type { Attachment, AttachmentKind, Card, Deck, Template } from "@koloda/srs";
import { CARD_STATES, cardFieldText, cardLayoutTitle, hasNamedCards } from "@koloda/srs-react/cards";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { ActionButton } from "./action-button";
import { cardMatchesFilters, countCardFilters, useCardFilters } from "./card-filters";
import { SetDueDate } from "./set-due-date";
import { sortCards } from "./sort-cards";
import { SuspendCards } from "./suspend-cards";

export type DeckCardsProps = {
  deck: Deck;
  onOpenCard: (cardId: Card["id"]) => void;
  onAdd: () => void;
  onOpenFilters: () => void;
  // INVARIANT: null while not selecting; the route owns it, so back can end the selection before leaving.
  selection: Card["id"][] | null;
  onSelectionChange: (selection: Card["id"][] | null) => void;
};

export function DeckCards({ deck, onOpenCard, onAdd, onOpenFilters, selection, onSelectionChange }: DeckCardsProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { getCardsQuery, getTemplateQuery, deleteEntriesMutation, resetCardsProgressMutation } = useMobileQueries();
  const deletion = useWriteMutation(deleteEntriesMutation(), ["entries", "reviews"]);
  const reset = useWriteMutation(resetCardsProgressMutation(), ["cards", "reviews"]);
  const cards = useQuery(getCardsQuery({ deckId: deck.id }));
  const deckTemplate = useQuery(getTemplateQuery(deck.templateId));
  const templateIds = [...new Set(cards.data?.map((card) => card.templateId))];
  const templates = useQueries({ queries: templateIds.map((id) => getTemplateQuery(id)) });
  const templateMap = new Map(templates.flatMap(({ data }) => (data ? [[data.id, data] as const] : [])));
  const attachmentKinds = useAttachmentKinds(cards.data ?? [], templateMap);
  const [search, setSearch] = useState("");
  const [filters] = useCardFilters(deck.id);
  const filterCount = countCardFilters(filters);

  if (cards.error || templates.some(({ error }) => error)) {
    return <Text style={[styles.message, { color: colors.danger }]}>{_(msg`mobile.cards.error`)}</Text>;
  }
  if (!cards.data) return null;

  const isFiltered = search.trim() !== "" || filterCount > 0;
  const now = new Date();
  const shown = sortCards(
    cards.data.filter(
      (card) => cardMatchesFilters(card, filters, now) && matchesSearch(card, templateMap.get(card.templateId), search),
    ),
    filters.sort,
    templateMap,
  );
  // INVARIANT: the count and every action cover only the selected cards that match the search and filter (CARDS-TABLE.md
  // §Selection); the hidden ones stay selected. The reset and the due date take only the graded ones.
  const selectedCards = shown.filter((card) => selection?.includes(card.id));
  // INVARIANT: deleting a card deletes its entry, with every card of it (ENTRIES.md §Deleting Entries).
  const selectedEntries = [...new Set(selectedCards.map((card) => card.entryId))];
  const selectedCount = selectedCards.length;
  const gradedShown = selectedCards.filter((card) => card.state > 0).map((card) => card.id);
  const gradedCount = gradedShown.length;
  const toggle = (id: Card["id"]) =>
    onSelectionChange(
      selection?.includes(id) ? selection.filter((selected) => selected !== id) : [...(selection ?? []), id],
    );
  const confirmDelete = () =>
    Alert.alert(
      _(msg`mobile.cards.delete.title ${selectedCount}`),
      _(msg`mobile.cards.delete.message`),
      [
        { text: _(msg`mobile.cards.delete.cancel`), style: "cancel" },
        {
          text: _(msg`mobile.cards.delete.confirm`),
          style: "destructive",
          onPress: () => deletion.mutate({ ids: selectedEntries }, { onSuccess: () => onSelectionChange(null) }),
        },
      ],
      { cancelable: true },
    );
  const confirmReset = () =>
    Alert.alert(
      _(msg`mobile.cards.reset.title ${gradedCount}`),
      _(msg`mobile.cards.reset.message`),
      [
        { text: _(msg`mobile.cards.reset.cancel`), style: "cancel" },
        {
          text: _(msg`mobile.cards.reset.confirm`),
          style: "destructive",
          onPress: () => reset.mutate({ ids: gradedShown }, { onSuccess: () => onSelectionChange(null) }),
        },
      ],
      { cancelable: true },
    );
  const selectionError = deletion.error ?? reset.error;

  return (
    <View style={styles.screen}>
      <View style={styles.controls}>
        {selection !== null ? (
          <View style={styles.selection}>
            <Text style={{ color: colors.text }}>{_(msg`mobile.cards.selected ${selectedCount}`)}</Text>
            <View style={styles.selectionActions}>
              <ActionButton
                label={_(msg`mobile.cards.reset`)}
                isDisabled={gradedCount === 0 || reset.isPending}
                onPress={confirmReset}
              />
              <ActionButton
                label={_(msg`mobile.cards.delete`)}
                isDanger
                isDisabled={selectedCount === 0 || deletion.isPending}
                onPress={confirmDelete}
              />
              <ActionButton label={_(msg`mobile.cards.selection-cancel`)} onPress={() => onSelectionChange(null)} />
            </View>
            <SetDueDate
              ids={gradedShown}
              message={_(msg`mobile.cards.due-date.message ${gradedCount}`)}
              onSuccess={() => onSelectionChange(null)}
            />
            <SuspendCards cards={selectedCards} />
            {selectionError && (
              <Text accessibilityRole="alert" style={{ color: colors.danger }}>
                {formatAppError(selectionError, _).message}
              </Text>
            )}
          </View>
        ) : /* WHY: a card is added with its deck's current template; without it there is nothing to fill in. */
        deckTemplate.data === null ? (
          <Text style={{ color: colors.muted }}>{_(msg`mobile.cards.add-no-template`)}</Text>
        ) : (
          <ActionButton label={_(msg`mobile.cards.add`)} isDisabled={!deckTemplate.data} onPress={onAdd} />
        )}
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={_(msg`mobile.cards.search`)}
          placeholderTextColor={colors.muted}
          accessibilityLabel={_(msg`mobile.cards.search`)}
          autoCorrect={false}
          style={[styles.search, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
        />
        <ActionButton
          label={
            filterCount > 0 ? _(msg`mobile.cards.filters.open-count ${filterCount}`) : _(msg`mobile.cards.filters.open`)
          }
          onPress={onOpenFilters}
        />
      </View>
      <CardList
        cards={shown}
        templateMap={templateMap}
        emptyText={isFiltered ? _(msg`mobile.cards.no-match`) : _(msg`mobile.cards.empty`)}
        attachmentKinds={attachmentKinds}
        isRefreshing={cards.isRefetching}
        selection={selection}
        onPressCard={(id) => (selection === null ? onOpenCard(id) : toggle(id))}
        onLongPressCard={(id) => (selection === null ? onSelectionChange([id]) : toggle(id))}
        onRefresh={() => {
          void cards.refetch();
          for (const template of templates) void template.refetch();
        }}
      />
    </View>
  );
}

// INVARIANT: matches the text the list would show for every field, ignoring case, as desktop's table search does.
function matchesSearch(card: Card, template: Template | undefined, search: string): boolean {
  const query = search.trim().toLowerCase();
  if (query === "") return true;
  const fieldCount = template?.content.fields.length ?? 0;
  return Array.from({ length: fieldCount }, (_, index) => cardFieldText(card, template, index)).some((text) =>
    text.toLowerCase().includes(query),
  );
}

// INVARIANT: one read for the list's shown fields, never one per row.
function useAttachmentKinds(
  cards: Card[],
  templateMap: Map<Template["id"], Template>,
): ReadonlyMap<Attachment["id"], AttachmentKind> {
  const { getAttachmentsQuery } = useMobileQueries();
  const ids = [
    ...new Set(
      cards.flatMap((card) =>
        LIST_FIELDS.flatMap((index) =>
          splitAttachmentMarks(cardFieldText(card, templateMap.get(card.templateId), index)).flatMap((part) =>
            typeof part === "string" ? [] : [part.attachmentId],
          ),
        ),
      ),
    ),
  ].sort();
  // WHY: the last kinds stay while new ones load, so a symbol does not flash back to the image's.
  const { data } = useQuery({
    ...getAttachmentsQuery(ids),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
  });
  return new Map((data ?? []).map((row) => [row.id, getAttachmentKind(row.mime)]));
}

type CardListProps = {
  cards: Card[];
  templateMap: Map<Template["id"], Template>;
  attachmentKinds: ReadonlyMap<Attachment["id"], AttachmentKind>;
  emptyText: string;
  isRefreshing: boolean;
  selection: Card["id"][] | null;
  onPressCard: (cardId: Card["id"]) => void;
  onLongPressCard: (cardId: Card["id"]) => void;
  onRefresh: () => void;
};

function CardList({
  cards,
  templateMap,
  attachmentKinds,
  emptyText,
  isRefreshing,
  selection,
  onPressCard,
  onLongPressCard,
  onRefresh,
}: CardListProps) {
  const colors = useAppColors();

  return (
    <FlatList
      data={cards}
      keyExtractor={(card) => card.id}
      refreshing={isRefreshing}
      onRefresh={onRefresh}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={<Text style={[styles.message, { color: colors.text }]}>{emptyText}</Text>}
      renderItem={({ item }) => (
        <CardRow
          card={item}
          template={templateMap.get(item.templateId)}
          attachmentKinds={attachmentKinds}
          isSelected={selection?.includes(item.id)}
          onPress={() => onPressCard(item.id)}
          onLongPress={() => onLongPressCard(item.id)}
        />
      )}
    />
  );
}

const LIST_FIELDS = [0, 1];

const KIND_SYMBOLS: Record<AttachmentKind, string> = { image: "🖼️", audio: "🔊", video: "🎬" };

// WHY: a card's media file reads as the object replacement character, which a native text view draws as a box, so it
// shows as a symbol of its kind (MEDIA.md §Where Media Shows). One with no row yet, such as one sync has not brought
// in, keeps the image's, as desktop's table does.
function listText(
  card: Card,
  template: Template | undefined,
  index: number,
  attachmentKinds: ReadonlyMap<Attachment["id"], AttachmentKind>,
): string {
  return splitAttachmentMarks(cardFieldText(card, template, index))
    .map((part) => (typeof part === "string" ? part : KIND_SYMBOLS[attachmentKinds.get(part.attachmentId) ?? "image"]))
    .join("");
}

type CardRowProps = {
  card: Card;
  template: Template | undefined;
  attachmentKinds: ReadonlyMap<Attachment["id"], AttachmentKind>;
  // INVARIANT: undefined while not selecting.
  isSelected: boolean | undefined;
  onPress: () => void;
  onLongPress: () => void;
};

function CardRow({ card, template, attachmentKinds, isSelected, onPress, onLongPress }: CardRowProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const formatTimestamp = useTimestampFormatter();
  const state = CARD_STATES[card.state];
  const dueAt = card.state > 0 && card.dueAt ? formatTimestamp(card.dueAt, "datetime") : null;

  return (
    <Pressable
      accessibilityRole={isSelected === undefined ? "button" : "checkbox"}
      accessibilityState={isSelected === undefined ? undefined : { checked: isSelected }}
      onPress={onPress}
      onLongPress={onLongPress}
      style={[
        styles.row,
        { borderColor: colors.border, backgroundColor: isSelected ? colors.codeBackground : "transparent" },
      ]}
    >
      <Text numberOfLines={1} style={[styles.first, { color: colors.text }]}>
        {listText(card, template, 0, attachmentKinds)}
      </Text>
      <Text numberOfLines={1} style={{ color: colors.muted }}>
        {listText(card, template, 1, attachmentKinds)}
      </Text>
      <View style={styles.meta}>
        {/* WHY: only a template with several layouts or a cloze one needs its cards named (CARDS.md §Mobile App). */}
        {template && hasNamedCards(template) && (
          <Text style={{ color: colors.muted }}>{cardLayoutTitle(card, template)}</Text>
        )}
        {state && <Text style={{ color: colors.text }}>{_(state.t)}</Text>}
        {card.isSuspended && <Text style={{ color: colors.muted }}>{_(msg`mobile.card.suspended`)}</Text>}
        {dueAt && <Text style={{ color: colors.muted }}>{_(msg`mobile.cards.due ${dueAt}`)}</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  controls: { padding: 16, gap: 12 },
  search: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderRadius: 10, fontSize: 16 },
  message: { padding: 16 },
  selection: { gap: 8 },
  selectionActions: { flexDirection: "row", gap: 12 },
  row: { paddingVertical: 12, paddingHorizontal: 16, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  first: { fontSize: 16 },
  // WHY: the state, the "Suspended" mark, and the due time are wider together than a small phone.
  meta: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 4 },
});
