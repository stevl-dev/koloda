import type { AddAIProfileData } from "@koloda/ai";
import type { RemoveAIProfileData, UpdateAIProfileData } from "@koloda/ai";
import type { DeleteConversationData, SetConversationData } from "@koloda/app";
import type { PatchSettingsData, SetSettingsData, SetSettingsValuesData, SettingsName } from "@koloda/settings";
import { queryKeys } from "@koloda/core-react";
import type { AppStatus } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type {
  AddAttachmentData,
  Algorithm,
  Attachment,
  CloneAlgorithmData,
  CloneTemplateData,
  CountNewCardsData,
  ConversationAttachment,
  Deck,
  DeleteAlgorithmData,
  DeleteDeckData,
  DeleteEntriesData,
  DeleteTemplateData,
  GetCardsParams,
  GetLessonDataParams,
  GetReviewsData,
  GetStatisticsData,
  InsertAlgorithmData,
  InsertDeckData,
  InsertEntryData,
  InsertTemplateData,
  LessonFilters,
  LessonResultData,
  ResetCardProgressData,
  ResetCardsProgressData,
  SetCardsDueDateData,
  SetCardsSuspendedData,
  SweepAttachmentsData,
  Template,
  UpdateAlgorithmData,
  UpdateDeckData,
  UpdateEntriesTagsData,
  UpdateEntryData,
  UpdateTemplateData,
} from "@koloda/srs";
import type { DB } from "@koloda/db-sqlite";
import {
  addAlgorithm,
  addAttachment,
  addConversationAttachment,
  addEntries,
  addEntry,
  addDeck,
  addTemplate,
  cloneAlgorithm,
  cloneTemplate,
  countNewCards,
  deleteAlgorithm,
  deleteEntries,
  deleteConversation,
  deleteDeck,
  deleteTemplate,
  getAlgorithm,
  getAlgorithmDecks,
  getAlgorithms,
  getAttachment,
  getAttachments,
  getAttachmentBytes,
  getConversationAttachment,
  getConversationAttachmentBytes,
  getCardReviewTotals,
  getDeckSubtreeTotals,
  getCards,
  getConversation,
  getConversations,
  getDeck,
  getDecks,
  getLessonData,
  getLessons,
  getReviews,
  getTags,
  getSettings,
  getTemplate,
  getTemplateDecks,
  getTemplates,
  getStatistics,
  getTodaysReviewTotals,
  patchSettings,
  resetCardProgress,
  resetCardsProgress,
  setCardsDueDate,
  setCardsSuspended,
  setConversation,
  setSettings,
  setSettingsValues,
  submitLessonResult,
  sweepAttachments,
  sweepConversationAttachments,
  updateAlgorithm,
  updateEntriesTags,
  updateEntry,
  updateDeck,
  updateTemplate,
} from "@koloda/db-sqlite";
import { addAIProfile, getAIProfiles, removeAIProfile, updateAIProfile } from "./ai";
import { clearData, getStatus, setupFromScratch } from "./setup";

export const webAppQueryOptions = {
  queryKey: queryKeys.app.status(),
  queryFn: (): Promise<AppStatus> => getStatus(),
  refetchOnReconnect: false,
  refetchOnWindowFocus: false,
  staleTime: Infinity,
};

export const webSetupMutationOptions = { mutationFn: setupFromScratch };

export const webClearDataMutationOptions = { mutationFn: clearData };

export const queriesFn = (db: DB): Queries => ({
  getSettingsQuery: <T extends SettingsName>(name: T) => ({
    queryKey: queryKeys.settings.detail(name),
    queryFn: () => getSettings<T>(db, name),
  }),
  setSettingsMutation: <T extends SettingsName>() => ({
    mutationFn: (data: SetSettingsData<T>) => setSettings<T>(db, data),
  }),
  patchSettingsMutation: <T extends SettingsName>() => ({
    mutationFn: (data: PatchSettingsData<T>) => patchSettings<T>(db, data),
  }),
  setSettingsValuesMutation: () => ({
    mutationFn: (data: SetSettingsValuesData) => setSettingsValues(db, data),
  }),
  getConversationQuery: (id: string) => ({
    queryKey: queryKeys.conversations.detail(id),
    queryFn: () => getConversation(db, id),
  }),
  getConversationsQuery: () => ({
    queryKey: queryKeys.conversations.all(),
    queryFn: () => getConversations(db),
  }),
  setConversationMutation: () => ({
    mutationFn: (data: SetConversationData) => setConversation(db, data),
  }),
  deleteConversationMutation: () => ({
    mutationFn: (data: DeleteConversationData) => deleteConversation(db, data),
  }),
  getAlgorithmsQuery: () => ({
    queryKey: queryKeys.algorithms.all(),
    queryFn: () => getAlgorithms(db),
  }),
  getAlgorithmQuery: (id: Algorithm["id"]) => ({
    queryKey: queryKeys.algorithms.detail(id),
    queryFn: () => getAlgorithm(db, id),
  }),
  addAlgorithmMutation: () => ({ mutationFn: (data: InsertAlgorithmData) => addAlgorithm(db, data) }),
  cloneAlgorithmMutation: () => ({ mutationFn: (data: CloneAlgorithmData) => cloneAlgorithm(db, data) }),
  updateAlgorithmMutation: () => ({ mutationFn: (data: UpdateAlgorithmData) => updateAlgorithm(db, data) }),
  deleteAlgorithmMutation: () => ({ mutationFn: (data: DeleteAlgorithmData) => deleteAlgorithm(db, data) }),
  getAlgorithmDecksQuery: (id: Algorithm["id"]) => ({
    queryKey: queryKeys.algorithms.decks(id),
    queryFn: () => getAlgorithmDecks(db, id),
  }),
  getDecksQuery: () => ({
    queryKey: queryKeys.decks.all(),
    queryFn: () => getDecks(db),
  }),
  getDeckQuery: (id: Deck["id"]) => ({
    queryKey: queryKeys.decks.detail(id),
    queryFn: () => getDeck(db, id),
  }),
  getDeckSubtreeTotalsQuery: (id: Deck["id"]) => ({
    queryKey: queryKeys.decks.subtreeTotals(id),
    queryFn: () => getDeckSubtreeTotals(db, id),
  }),
  addDeckMutation: () => ({ mutationFn: (data: InsertDeckData) => addDeck(db, data) }),
  updateDeckMutation: () => ({ mutationFn: (data: UpdateDeckData) => updateDeck(db, data) }),
  deleteDeckMutation: () => ({ mutationFn: (data: DeleteDeckData) => deleteDeck(db, data) }),
  getTemplatesQuery: () => ({
    queryKey: queryKeys.templates.all(),
    queryFn: () => getTemplates(db),
  }),
  getTemplateQuery: (id: Template["id"]) => ({
    queryKey: queryKeys.templates.detail(id),
    queryFn: () => getTemplate(db, id),
  }),
  addTemplateMutation: () => ({ mutationFn: (data: InsertTemplateData) => addTemplate(db, data) }),
  cloneTemplateMutation: () => ({ mutationFn: (data: CloneTemplateData) => cloneTemplate(db, data) }),
  updateTemplateMutation: () => ({ mutationFn: (data: UpdateTemplateData) => updateTemplate(db, data) }),
  deleteTemplateMutation: () => ({ mutationFn: (data: DeleteTemplateData) => deleteTemplate(db, data) }),
  getTemplateDecksQuery: (id: Template["id"]) => ({
    queryKey: queryKeys.templates.decks(id),
    queryFn: () => getTemplateDecks(db, { id }),
  }),
  countNewCardsQuery: (data: CountNewCardsData) => ({
    queryKey: queryKeys.templates.newCards(data),
    queryFn: () => countNewCards(db, data),
  }),
  getCardsQuery: (params: GetCardsParams) => ({
    queryKey: queryKeys.cards.deck(params),
    queryFn: () => getCards(db, params),
  }),
  addEntryMutation: () => ({ mutationFn: (data: InsertEntryData) => addEntry(db, data) }),
  addEntriesMutation: () => ({ mutationFn: (data: InsertEntryData[]) => addEntries(db, data) }),
  updateEntryMutation: () => ({ mutationFn: (data: UpdateEntryData) => updateEntry(db, data) }),
  deleteEntriesMutation: () => ({ mutationFn: (data: DeleteEntriesData) => deleteEntries(db, data) }),
  updateEntriesTagsMutation: () => ({ mutationFn: (data: UpdateEntriesTagsData) => updateEntriesTags(db, data) }),
  getTagsQuery: () => ({ queryKey: queryKeys.tags.all(), queryFn: () => getTags(db) }),
  resetCardProgressMutation: () => ({ mutationFn: (data: ResetCardProgressData) => resetCardProgress(db, data) }),
  setCardsDueDateMutation: () => ({
    mutationFn: (data: SetCardsDueDateData) => setCardsDueDate(db, data),
  }),
  setCardsSuspendedMutation: () => ({
    mutationFn: (data: SetCardsSuspendedData) => setCardsSuspended(db, data),
  }),
  resetCardsProgressMutation: () => ({ mutationFn: (data: ResetCardsProgressData) => resetCardsProgress(db, data) }),
  getLessonsQuery: (filters?: LessonFilters) => ({
    queryKey: queryKeys.lessons.all(filters),
    queryFn: () => getLessons(db, new Date(), filters),
  }),
  getTodayReviewTotalsQuery: () => ({
    queryKey: queryKeys.lessons.todayReviewTotals(),
    queryFn: () => getTodaysReviewTotals(db),
  }),
  getLessonDataQuery: (params: GetLessonDataParams) => ({
    queryKey: queryKeys.lessons.data(params),
    queryFn: () => getLessonData(db, new Date(), params.filters, params.amounts),
  }),
  getStatisticsQuery: (params: GetStatisticsData) => ({
    queryKey: queryKeys.statistics.detail(params),
    queryFn: () => getStatistics(db, params),
  }),
  submitLessonResultMutation: () => ({ mutationFn: (data: LessonResultData) => submitLessonResult(db, data) }),
  getReviewsQuery: (data: GetReviewsData) => ({
    queryKey: queryKeys.reviews.card(data),
    queryFn: () => getReviews(db, data),
  }),
  getCardReviewTotalsQuery: (params: GetCardsParams) => ({
    queryKey: queryKeys.reviews.deckTotals(params),
    queryFn: () => getCardReviewTotals(db, params),
  }),
  getAttachmentQuery: (id: Attachment["id"]) => ({
    queryKey: queryKeys.attachments.detail(id),
    queryFn: async () => {
      const [attachment, bytes] = await Promise.all([getAttachment(db, id), getAttachmentBytes(db, id)]);
      return attachment && bytes ? { ...attachment, bytes } : null;
    },
  }),
  getAttachmentsQuery: (ids: Attachment["id"][]) => ({
    queryKey: queryKeys.attachments.rows(ids),
    queryFn: () => getAttachments(db, ids),
  }),
  addAttachmentMutation: () => ({ mutationFn: (data: AddAttachmentData) => addAttachment(db, data) }),
  sweepAttachmentsMutation: () => ({ mutationFn: (data: SweepAttachmentsData) => sweepAttachments(db, data) }),
  getConversationAttachmentQuery: (id: ConversationAttachment["id"]) => ({
    queryKey: queryKeys.conversationAttachments.detail(id),
    queryFn: async () => {
      const [attachment, bytes] = await Promise.all([
        getConversationAttachment(db, id),
        getConversationAttachmentBytes(db, id),
      ]);
      return attachment && bytes ? { ...attachment, bytes } : null;
    },
  }),
  addConversationAttachmentMutation: () => ({
    mutationFn: (data: AddAttachmentData) => addConversationAttachment(db, data),
  }),
  sweepConversationAttachmentsMutation: () => ({
    mutationFn: (data: SweepAttachmentsData) => sweepConversationAttachments(db, data),
  }),
  addAIProfileMutation: () => ({ mutationFn: (data: AddAIProfileData) => addAIProfile(db, data) }),
  updateAIProfileMutation: () => ({ mutationFn: (data: UpdateAIProfileData) => updateAIProfile(db, data) }),
  removeAIProfileMutation: () => ({ mutationFn: (data: RemoveAIProfileData) => removeAIProfile(db, data) }),
  getAIProfilesQuery: () => ({
    queryKey: queryKeys.ai.profiles(),
    queryFn: () => getAIProfiles(db),
  }),
});
