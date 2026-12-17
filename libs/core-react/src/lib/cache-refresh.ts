import { hashKey } from "@tanstack/react-query";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { queryKeys } from "./query-keys";

/**
 * A kind of stored row that a local write or a sync changes.
 *
 * The strings are the sync wire names (`SyncKind` in `@koloda/native-host`, which this package does not import),
 * so the desktop app passes a sync event's kinds straight to `refreshKinds`.
 * Ruling: `docs/decisions/CACHE-REFRESH.md`.
 */
export type DataKind =
  | "entries"
  | "cards"
  | "reviews"
  | "decks"
  | "templates"
  | "algorithms"
  | "algorithm_revisions"
  | "settings.learning";

const LESSONS: readonly QueryKey[] = [
  queryKeys.lessons.all(),
  queryKeys.lessons.dataAll(),
  queryKeys.lessons.todayReviewTotals(),
];

const STATISTICS = queryKeys.statistics.all();

// INVARIANT: every kind a write or the sync engine can change has an entry; those rows change nowhere else.
// Each entry lists the query prefixes whose screens read that kind's rows.
const CARDS: readonly QueryKey[] = [
  queryKeys.cards.all(),
  queryKeys.templates.all(),
  queryKeys.decks.subtreeTotalsAll(),
  ...LESSONS,
  STATISTICS,
];

export const DATA_KIND_QUERY_KEYS: Record<DataKind, readonly QueryKey[]> = {
  // WHY: a card shows its entry's content, and a template is locked while an entry uses it; an entry's add or delete
  // adds or deletes its cards. The library's tags are its entries'.
  entries: [...CARDS, queryKeys.tags.all()],
  cards: CARDS,
  reviews: [queryKeys.reviews.all(), ...LESSONS, STATISTICS],
  // WHY: deck usage counts feed the delete guards on presets and templates, and lesson rows carry the deck title.
  // A move changes which cards a deck's subtree holds.
  decks: [
    queryKeys.decks.all(),
    queryKeys.decks.subtreeTotalsAll(),
    queryKeys.cards.subtreeAll(),
    queryKeys.reviews.deckTotalsSubtreeAll(),
    queryKeys.algorithms.decksAll(),
    queryKeys.templates.decksAll(),
    ...LESSONS,
    STATISTICS,
  ],
  templates: [
    queryKeys.templates.all(),
    queryKeys.templates.decksAll(),
    queryKeys.cards.all(),
    queryKeys.lessons.dataAll(),
  ],
  // WHY: statistics show the deck preset's desired retention.
  algorithms: [queryKeys.algorithms.all(), queryKeys.algorithms.decksAll(), ...LESSONS, STATISTICS],
  algorithm_revisions: [queryKeys.algorithms.all()],
  // WHY: today's totals and statistics follow the learning-day window.
  "settings.learning": [queryKeys.settings.detail("learning"), ...LESSONS, STATISTICS],
};

export function refreshKinds(queryClient: QueryClient, kinds: readonly DataKind[]): void {
  const keys = new Map<string, QueryKey>();
  for (const kind of kinds) {
    for (const queryKey of DATA_KIND_QUERY_KEYS[kind]) keys.set(hashKey(queryKey), queryKey);
  }
  for (const queryKey of keys.values()) void queryClient.invalidateQueries({ queryKey });
}
