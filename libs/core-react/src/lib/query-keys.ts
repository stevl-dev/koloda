import type { SettingsName } from "@koloda/settings";
import type {
  Algorithm,
  Attachment,
  CountNewCardsData,
  Deck,
  GetCardsParams,
  GetLessonDataParams,
  GetReviewsData,
  GetStatisticsData,
  LessonFilters,
  Template,
} from "@koloda/srs";

/** Database status a host reports for the app query: web reports all three, desktop `"blank" | "ok"` (`DbStatus`). */
export type AppStatus = "blank" | "ok" | "incompatible";

export const queryKeys = {
  ai: {
    profiles: () => ["ai", "profiles"] as const,
    models: (profileId: string) => ["ai", "models", profileId] as const,
  },
  algorithms: {
    all: () => ["algorithms"] as const,
    detail: (id: Algorithm["id"]) => ["algorithms", String(id)] as const,
    decks: (id: Algorithm["id"]) => ["algorithm_decks", String(id)] as const,
    // WHY: deck mutations change which decks reference any algorithm; invalidate
    // every per-algorithm deck list via this prefix.
    decksAll: () => ["algorithm_decks"] as const,
  },
  app: {
    status: () => ["app"] as const,
  },
  attachments: {
    detail: (id: Attachment["id"]) => ["attachments", id] as const,
    // WHY: no synced kind refreshes it; the desktop's sync events invalidate every batch when sync reports the ids it
    // fetched (`fetchedAttachmentsAtom`).
    rows: (ids: Attachment["id"][]) => ["attachments", "rows", ...ids] as const,
    rowsAll: () => ["attachments", "rows"] as const,
    // WHY: no synced kind refreshes it; the phone's sync events invalidate it for each id sync fetched.
    file: (id: Attachment["id"]) => ["attachments", "file", id] as const,
  },
  conversationAttachments: {
    detail: (id: Attachment["id"]) => ["conversation_attachments", id] as const,
  },
  cards: {
    all: () => ["cards"] as const,
    // WHY: a subtree list sits under one prefix of its own, so a deck move refreshes every subtree list at once
    // (`subtreeAll`); deck ids are UUIDs, so "subtree" cannot name a deck.
    deck: ({ deckId, withSubdecks }: GetCardsParams): readonly ["cards", ...string[]] =>
      withSubdecks ? ["cards", "subtree", String(deckId)] : ["cards", String(deckId)],
    subtreeAll: () => ["cards", "subtree"] as const,
  },
  conversations: {
    all: () => ["conversations"] as const,
    detail: (id: string) => ["conversations", id] as const,
  },
  decks: {
    all: () => ["decks"] as const,
    detail: (id: Deck["id"]) => ["decks", String(id)] as const,
    subtreeTotals: (id: Deck["id"]) => ["deck_subtree_totals", String(id)] as const,
    // WHY: outside the `decks` prefix, so a card change refreshes the counts without every deck query.
    subtreeTotalsAll: () => ["deck_subtree_totals"] as const,
  },
  lessons: {
    // WHY: normalize missing filters to {} so invalidations like all() and all({})
    // match queries created without arguments; otherwise staleTime keeps serving
    // cached lesson lists that invalidations never reach.
    all: (filters?: LessonFilters) => ["lessons", { filters: filters ?? {} }] as const,
    data: (params: GetLessonDataParams) => ["lesson_data", params] as const,
    // WHY: sync changes the rows behind every open lesson; invalidate each
    // per-params lesson-data entry via this prefix.
    dataAll: () => ["lesson_data"] as const,
    todayReviewTotals: () => ["today_review_totals"] as const,
  },
  settings: {
    detail: (name: SettingsName) => ["settings", name] as const,
  },
  reviews: {
    // WHY: synced reviews can belong to any card; invalidate every per-card
    // review list via this prefix.
    all: () => ["reviews"] as const,
    card: (data: GetReviewsData) => ["reviews", String(data.cardId)] as const,
    deckTotals: ({ deckId, withSubdecks }: GetCardsParams): readonly ["reviews", "deck-totals", ...string[]] =>
      withSubdecks ? ["reviews", "deck-totals", "subtree", String(deckId)] : ["reviews", "deck-totals", String(deckId)],
    deckTotalsSubtreeAll: () => ["reviews", "deck-totals", "subtree"] as const,
  },
  statistics: {
    all: () => ["statistics"] as const,
    detail: ({ deckId, withSubdecks }: GetStatisticsData) =>
      ["statistics", { deckId: deckId ?? null, withSubdecks: !!deckId && !!withSubdecks }] as const,
  },
  sync: {
    status: () => ["sync", "status"] as const,
    deviceName: () => ["sync", "device_name"] as const,
    devices: () => ["sync", "devices"] as const,
  },
  tags: {
    all: () => ["tags"] as const,
  },
  templates: {
    all: () => ["templates"] as const,
    detail: (id: Template["id"]) => ["templates", String(id)] as const,
    decks: (id: Template["id"]) => ["template_decks", String(id)] as const,
    // WHY: deck mutations change which decks reference any template; invalidate
    // every per-template deck list via this prefix.
    decksAll: () => ["template_decks"] as const,
    // WHY: under the templates prefix, so a card or template change refreshes the count (`cache-refresh.ts`).
    newCards: ({ id, layouts }: CountNewCardsData) => ["templates", String(id), "new_cards", layouts] as const,
  },
} as const;
