import type { AddAIProfileData, AIProfile, RemoveAIProfileData, UpdateAIProfileData } from "@koloda/ai";
import { toConversationListItem } from "@koloda/app";
import type { Conversation, DeleteConversationData, SetConversationData } from "@koloda/app";
import { queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type { AllowedSettings, PatchSettingsData, SetSettingsData, SettingsName } from "@koloda/settings";
import type {
  Algorithm,
  Attachment,
  Card,
  CloneAlgorithmData,
  CloneTemplateData,
  Deck,
  DeckWithOnlyTitle,
  DeleteAlgorithmData,
  DeleteCardData,
  DeleteCardsData,
  DeleteDeckData,
  DeleteTemplateData,
  GetCardsParams,
  GetLessonDataParams,
  GetReviewsData,
  InsertAlgorithmData,
  InsertCardData,
  InsertCardsResponse,
  InsertDeckData,
  InsertTemplateData,
  LessonData,
  LessonFilters,
  LessonResultData,
  LessonsResult,
  ResetCardProgressData,
  Review,
  Template,
  TodaysReviewTotals,
  UpdateAlgorithmData,
  UpdateCardData,
  UpdateDeckData,
  UpdateTemplateData,
} from "@koloda/srs";
import type { QueryKey, QueryOptions } from "@tanstack/react-query";
import type { KolodaFacade } from "./facade";
import { call, read, wireArgs } from "./facade";
import { createMobileSyncQueries } from "./sync-queries";
import type { MobileSyncQueries } from "./sync-queries";

// INVARIANT: the same keys as the other hosts' queries, so cache refreshes after a sync reach these queries too.
export type MobileQueries = Pick<
  Queries,
  | "getDecksQuery"
  | "addDeckMutation"
  | "updateDeckMutation"
  | "deleteDeckMutation"
  | "getAlgorithmsQuery"
  | "getAlgorithmQuery"
  | "updateAlgorithmMutation"
  | "addAlgorithmMutation"
  | "cloneAlgorithmMutation"
  | "deleteAlgorithmMutation"
  | "getAlgorithmDecksQuery"
  | "getTemplatesQuery"
  | "getCardsQuery"
  | "getTemplateQuery"
  | "getDeckQuery"
  | "updateTemplateMutation"
  | "addTemplateMutation"
  | "cloneTemplateMutation"
  | "deleteTemplateMutation"
  | "getTemplateDecksQuery"
  | "getReviewsQuery"
  | "addCardMutation"
  | "addCardsMutation"
  | "updateCardMutation"
  | "deleteCardMutation"
  | "deleteCardsMutation"
  | "resetCardProgressMutation"
  | "getLessonsQuery"
  | "getLessonDataQuery"
  | "submitLessonResultMutation"
  | "getSettingsQuery"
  | "setSettingsMutation"
  | "patchSettingsMutation"
  | "getTodayReviewTotalsQuery"
  | "getAIProfilesQuery"
  | "addAIProfileMutation"
  | "updateAIProfileMutation"
  | "removeAIProfileMutation"
  | "getConversationQuery"
  | "getConversationsQuery"
  | "setConversationMutation"
  | "deleteConversationMutation"
> & {
  // WHY: native images load from files, so the phone reads a card image as a cache file path, not as bytes.
  getAttachmentFileQuery: (id: Attachment["id"]) => QueryOptions<string | null> & { queryKey: QueryKey };
  sync: MobileSyncQueries;
  // WHY: the `uuid` package cannot mint ids under Hermes, so the façade mints the ids a form adds.
  newId: () => string;
};

export function createMobileQueries(facade: KolodaFacade, cacheDir: string): MobileQueries {
  return {
    getDecksQuery: () => ({
      queryKey: queryKeys.decks.all(),
      queryFn: () => read<Deck[]>(() => facade.getDecks()),
    }),
    getDeckQuery: (id: Deck["id"]) => ({
      queryKey: queryKeys.decks.detail(id),
      queryFn: () => read<Deck | null>(() => facade.getDeck(id)),
    }),
    addDeckMutation: () => ({
      mutationFn: (data: InsertDeckData) => read<Deck>(() => facade.addDeck(wireArgs(data))),
    }),
    updateDeckMutation: () => ({
      mutationFn: (data: UpdateDeckData) => read<Deck>(() => facade.updateDeck(wireArgs(data))),
    }),
    deleteDeckMutation: () => ({
      mutationFn: (data: DeleteDeckData) => call(() => facade.deleteDeck(wireArgs(data))),
    }),
    getAlgorithmsQuery: () => ({
      queryKey: queryKeys.algorithms.all(),
      queryFn: () => read<Algorithm[]>(() => facade.getAlgorithms()),
    }),
    getAlgorithmQuery: (id: Algorithm["id"]) => ({
      queryKey: queryKeys.algorithms.detail(id),
      queryFn: () => read<Algorithm | null>(() => facade.getAlgorithm(id)),
    }),
    updateAlgorithmMutation: () => ({
      mutationFn: (data: UpdateAlgorithmData) => read<Algorithm>(() => facade.updateAlgorithm(wireArgs(data))),
    }),
    addAlgorithmMutation: () => ({
      mutationFn: (data: InsertAlgorithmData) => read<Algorithm>(() => facade.addAlgorithm(wireArgs(data))),
    }),
    cloneAlgorithmMutation: () => ({
      mutationFn: (data: CloneAlgorithmData) => read<Algorithm>(() => facade.cloneAlgorithm(wireArgs(data))),
    }),
    deleteAlgorithmMutation: () => ({
      mutationFn: (data: DeleteAlgorithmData) => call(() => facade.deleteAlgorithm(wireArgs(data))),
    }),
    getAlgorithmDecksQuery: (id: Algorithm["id"]) => ({
      queryKey: queryKeys.algorithms.decks(id),
      queryFn: () => read<DeckWithOnlyTitle[]>(() => facade.getAlgorithmDecks(id)),
    }),
    getTemplatesQuery: () => ({
      queryKey: queryKeys.templates.all(),
      queryFn: () => read<Template[]>(() => facade.getTemplates()),
    }),
    getCardsQuery: (params: GetCardsParams) => ({
      queryKey: queryKeys.cards.deck(params),
      queryFn: () => read<Card[]>(() => facade.getCards(wireArgs(params))),
    }),
    getTemplateQuery: (id: Template["id"]) => ({
      queryKey: queryKeys.templates.detail(id),
      queryFn: () => read<Template | null>(() => facade.getTemplate(id)),
    }),
    updateTemplateMutation: () => ({
      mutationFn: (data: UpdateTemplateData) => read<Template>(() => facade.updateTemplate(wireArgs(data))),
    }),
    addTemplateMutation: () => ({
      mutationFn: (data: InsertTemplateData) => read<Template>(() => facade.addTemplate(wireArgs(data))),
    }),
    cloneTemplateMutation: () => ({
      mutationFn: (data: CloneTemplateData) => read<Template>(() => facade.cloneTemplate(wireArgs(data))),
    }),
    deleteTemplateMutation: () => ({
      mutationFn: (data: DeleteTemplateData) => call(() => facade.deleteTemplate(wireArgs(data))),
    }),
    getTemplateDecksQuery: (id: Template["id"]) => ({
      queryKey: queryKeys.templates.decks(id),
      queryFn: () => read<DeckWithOnlyTitle[]>(() => facade.getTemplateDecks(id)),
    }),
    addCardMutation: () => ({
      mutationFn: (data: InsertCardData) => read<Card>(() => facade.addCard(wireArgs(data))),
    }),
    addCardsMutation: () => ({
      mutationFn: (data: InsertCardData[]) => read<InsertCardsResponse>(() => facade.addCards(wireArgs(data))),
    }),
    updateCardMutation: () => ({
      mutationFn: (data: UpdateCardData) => read<Card>(() => facade.updateCard(wireArgs(data))),
    }),
    deleteCardMutation: () => ({
      mutationFn: (data: DeleteCardData) => call(() => facade.deleteCard(wireArgs(data))),
    }),
    deleteCardsMutation: () => ({
      mutationFn: (data: DeleteCardsData) => call(() => facade.deleteCards(wireArgs(data))),
    }),
    resetCardProgressMutation: () => ({
      mutationFn: (data: ResetCardProgressData) => read<Card>(() => facade.resetCardProgress(wireArgs(data))),
    }),
    getReviewsQuery: (params: GetReviewsData) => ({
      queryKey: queryKeys.reviews.card(params),
      queryFn: () => read<Review[]>(() => facade.getReviews(wireArgs(params))),
    }),
    getSettingsQuery: <T extends SettingsName>(name: T) => ({
      queryKey: queryKeys.settings.detail(name),
      // WHY: the façade returns any slice; `Queries` narrows the result to the requested `T`, as on desktop.
      queryFn: async () =>
        (await read<AllowedSettings<SettingsName> | null>(() => facade.getSettings(name))) as AllowedSettings<T> | null,
    }),
    setSettingsMutation: <T extends SettingsName>() => ({
      mutationFn: (data: SetSettingsData<T>) => read<AllowedSettings<T>>(() => facade.setSettings(wireArgs(data))),
    }),
    patchSettingsMutation: <T extends SettingsName>() => ({
      mutationFn: (data: PatchSettingsData<T>) => read<AllowedSettings<T>>(() => facade.patchSettings(wireArgs(data))),
    }),
    getTodayReviewTotalsQuery: () => ({
      queryKey: queryKeys.lessons.todayReviewTotals(),
      queryFn: () => read<TodaysReviewTotals>(() => facade.getTodaysReviewTotals()),
    }),
    getLessonsQuery: (filters?: LessonFilters) => ({
      queryKey: queryKeys.lessons.all(filters),
      queryFn: () => read<LessonsResult>(() => facade.getLessons(wireArgs({ dueAt: Date.now(), filters }))),
    }),
    getLessonDataQuery: (params: GetLessonDataParams) => ({
      queryKey: queryKeys.lessons.data(params),
      queryFn: () => read<LessonData | null>(() => facade.getLessonData(wireArgs(params))),
    }),
    getAIProfilesQuery: () => ({
      queryKey: queryKeys.ai.profiles(),
      queryFn: () => read<AIProfile[]>(() => facade.getAiProfiles()),
    }),
    // WHY: the façade returns the stored profile, but `Queries` declares `void`, as desktop's adapter does.
    addAIProfileMutation: () => ({
      mutationFn: async (data: AddAIProfileData) => {
        await call(() => facade.addAiProfile(wireArgs(data)));
      },
    }),
    updateAIProfileMutation: () => ({
      mutationFn: async (data: UpdateAIProfileData) => {
        await call(() => facade.updateAiProfile(wireArgs(data)));
      },
    }),
    removeAIProfileMutation: () => ({
      mutationFn: (data: RemoveAIProfileData) => call(() => facade.removeAiProfile(wireArgs(data))),
    }),
    getConversationQuery: (id: string) => ({
      queryKey: queryKeys.conversations.detail(id),
      queryFn: () => read<Conversation | null>(() => facade.getConversation(id)),
    }),
    getConversationsQuery: () => ({
      queryKey: queryKeys.conversations.all(),
      queryFn: async () => (await read<Conversation[]>(() => facade.getConversations())).map(toConversationListItem),
    }),
    setConversationMutation: () => ({
      mutationFn: (data: SetConversationData) => read<Conversation>(() => facade.setConversation(wireArgs(data))),
    }),
    deleteConversationMutation: () => ({
      mutationFn: (data: DeleteConversationData) => call(() => facade.deleteConversation(data.id)),
    }),
    sync: createMobileSyncQueries(facade),
    newId: () => facade.newId(),
    getAttachmentFileQuery: (id: Attachment["id"]) => ({
      queryKey: ["attachment_file", id],
      queryFn: async () => (await call(() => facade.attachmentFile(id, cacheDir))) ?? null,
      staleTime: Infinity,
    }),
    submitLessonResultMutation: () => ({
      mutationFn: (data: LessonResultData) => call(() => facade.submitLessonResult(wireArgs(data))),
    }),
  };
}
