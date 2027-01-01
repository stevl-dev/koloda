import type { AddAIProfileData, RemoveAIProfileData, UpdateAIProfileData } from "@koloda/ai";
import type { DeleteConversationData, SetConversationData } from "@koloda/app";
import type {
  AllowedSettings,
  PatchSettingsData,
  SetSettingsData,
  SetSettingsValuesData,
  SettingsName,
} from "@koloda/settings";
import { queryKeys } from "@koloda/core-react";
import type { AppStatus, Queries } from "@koloda/core-react";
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
import { base64ToBytes, bytesToBase64 } from "@koloda/native-host";
import { invoke } from "./electron";
import { getStatus, seedDB } from "./setup";

export const appQueryOptions = {
  queryKey: queryKeys.app.status(),
  queryFn: (): Promise<AppStatus> => getStatus(),
  refetchOnReconnect: false,
  refetchOnWindowFocus: false,
  staleTime: Infinity,
};

export const appSetupMutationOptions = { mutationFn: seedDB };

export const queriesFn = (): Queries => ({
  getSettingsQuery: <T extends SettingsName>(name: T) => ({
    queryKey: queryKeys.settings.detail(name),
    // WHY: the contract types the result per channel (`AllowedSettings<SettingsName>`);
    // `Queries` narrows it to the requested `T`, so the adapter asserts here.
    queryFn: async () => (await invoke("get_settings", { name })) as AllowedSettings<T> | null,
  }),
  setSettingsMutation: <T extends SettingsName>() => ({
    mutationFn: async (data: SetSettingsData<T>) => (await invoke("set_settings", data)) as AllowedSettings<T>,
  }),
  patchSettingsMutation: <T extends SettingsName>() => ({
    mutationFn: async (data: PatchSettingsData<T>) => (await invoke("patch_settings", data)) as AllowedSettings<T>,
  }),
  setSettingsValuesMutation: () => ({
    mutationFn: (data: SetSettingsValuesData) => invoke("set_settings_values", data),
  }),
  getConversationQuery: (id: string) => ({
    queryKey: queryKeys.conversations.detail(id),
    queryFn: () => invoke("get_conversation", { id }),
  }),
  getConversationsQuery: () => ({
    queryKey: queryKeys.conversations.all(),
    queryFn: () => invoke("get_conversations", null),
  }),
  setConversationMutation: () => ({
    mutationFn: (data: SetConversationData) => invoke("set_conversation", data),
  }),
  deleteConversationMutation: () => ({
    mutationFn: (data: DeleteConversationData) => invoke("delete_conversation", { id: data.id }),
  }),
  getAlgorithmsQuery: () => ({
    queryKey: queryKeys.algorithms.all(),
    queryFn: () => invoke("get_algorithms", null),
  }),
  getAlgorithmQuery: (id: Algorithm["id"]) => ({
    queryKey: queryKeys.algorithms.detail(id),
    queryFn: () => invoke("get_algorithm", { id }),
  }),
  addAlgorithmMutation: () => ({
    mutationFn: (data: InsertAlgorithmData) => invoke("add_algorithm", data),
  }),
  cloneAlgorithmMutation: () => ({
    mutationFn: (data: CloneAlgorithmData) => invoke("clone_algorithm", data),
  }),
  updateAlgorithmMutation: () => ({
    mutationFn: (data: UpdateAlgorithmData) => invoke("update_algorithm", data),
  }),
  deleteAlgorithmMutation: () => ({
    mutationFn: (data: DeleteAlgorithmData) => invoke("delete_algorithm", data),
  }),
  getAlgorithmDecksQuery: (id: Algorithm["id"]) => ({
    queryKey: queryKeys.algorithms.decks(id),
    queryFn: () => invoke("get_algorithm_decks", { id }),
  }),
  getDecksQuery: () => ({
    queryKey: queryKeys.decks.all(),
    queryFn: () => invoke("get_decks", null),
  }),
  getDeckQuery: (id: Deck["id"]) => ({
    queryKey: queryKeys.decks.detail(id),
    queryFn: () => invoke("get_deck", { id }),
  }),
  getDeckSubtreeTotalsQuery: (id: Deck["id"]) => ({
    queryKey: queryKeys.decks.subtreeTotals(id),
    queryFn: () => invoke("get_deck_subtree_totals", { id }),
  }),
  addDeckMutation: () => ({
    mutationFn: (data: InsertDeckData) => invoke("add_deck", data),
  }),
  updateDeckMutation: () => ({
    mutationFn: (data: UpdateDeckData) => invoke("update_deck", data),
  }),
  deleteDeckMutation: () => ({
    mutationFn: (data: DeleteDeckData) => invoke("delete_deck", data),
  }),
  getTemplatesQuery: () => ({
    queryKey: queryKeys.templates.all(),
    queryFn: () => invoke("get_templates", null),
  }),
  getTemplateQuery: (id: Template["id"]) => ({
    queryKey: queryKeys.templates.detail(id),
    queryFn: () => invoke("get_template", { id }),
  }),
  addTemplateMutation: () => ({
    mutationFn: (data: InsertTemplateData) => invoke("add_template", data),
  }),
  cloneTemplateMutation: () => ({
    mutationFn: (data: CloneTemplateData) => invoke("clone_template", data),
  }),
  updateTemplateMutation: () => ({
    mutationFn: (data: UpdateTemplateData) => invoke("update_template", data),
  }),
  deleteTemplateMutation: () => ({
    mutationFn: (data: DeleteTemplateData) => invoke("delete_template", data),
  }),
  getTemplateDecksQuery: (id: Template["id"]) => ({
    queryKey: queryKeys.templates.decks(id),
    queryFn: () => invoke("get_template_decks", { id }),
  }),
  countNewCardsQuery: (data: CountNewCardsData) => ({
    queryKey: queryKeys.templates.newCards(data),
    queryFn: () => invoke("count_new_cards", data),
  }),
  getCardsQuery: (params: GetCardsParams) => ({
    queryKey: queryKeys.cards.deck(params),
    queryFn: () => invoke("get_cards", params),
  }),
  addEntryMutation: () => ({
    mutationFn: (data: InsertEntryData) => invoke("add_entry", data),
  }),
  addEntriesMutation: () => ({
    mutationFn: (data: InsertEntryData[]) => invoke("add_entries", data),
  }),
  updateEntryMutation: () => ({
    mutationFn: (data: UpdateEntryData) => invoke("update_entry", data),
  }),
  deleteEntriesMutation: () => ({
    mutationFn: (data: DeleteEntriesData) => invoke("delete_entries", data),
  }),
  updateEntriesTagsMutation: () => ({
    mutationFn: (data: UpdateEntriesTagsData) => invoke("update_entries_tags", data),
  }),
  getTagsQuery: () => ({
    queryKey: queryKeys.tags.all(),
    queryFn: () => invoke("get_tags", null),
  }),
  resetCardProgressMutation: () => ({
    mutationFn: (data: ResetCardProgressData) => invoke("reset_card_progress", data),
  }),
  setCardsDueDateMutation: () => ({
    mutationFn: (data: SetCardsDueDateData) => invoke("set_cards_due_date", data),
  }),
  setCardsSuspendedMutation: () => ({
    mutationFn: (data: SetCardsSuspendedData) => invoke("set_cards_suspended", data),
  }),
  resetCardsProgressMutation: () => ({
    mutationFn: (data: ResetCardsProgressData) => invoke("reset_cards_progress", data),
  }),
  getLessonsQuery: (filters?: LessonFilters) => ({
    queryKey: queryKeys.lessons.all(filters),
    queryFn: () => invoke("get_lessons", { filters }),
  }),
  getTodayReviewTotalsQuery: () => ({
    queryKey: queryKeys.lessons.todayReviewTotals(),
    queryFn: () => invoke("get_todays_review_totals", null),
  }),
  getLessonDataQuery: (params: GetLessonDataParams) => ({
    queryKey: queryKeys.lessons.data(params),
    queryFn: () => invoke("get_lesson_data", params),
  }),
  getStatisticsQuery: (params: GetStatisticsData) => ({
    queryKey: queryKeys.statistics.detail(params),
    queryFn: () => invoke("get_statistics", params),
  }),
  submitLessonResultMutation: () => ({
    mutationFn: (data: LessonResultData) => invoke("submit_lesson_result", data),
  }),
  getReviewsQuery: (params: GetReviewsData) => ({
    queryKey: queryKeys.reviews.card(params),
    queryFn: () => invoke("get_reviews", params),
  }),
  getCardReviewTotalsQuery: (params: GetCardsParams) => ({
    queryKey: queryKeys.reviews.deckTotals(params),
    queryFn: () => invoke("get_card_review_totals", params),
  }),
  getAttachmentsQuery: (ids: Attachment["id"][]) => ({
    queryKey: queryKeys.attachments.rows(ids),
    queryFn: () => invoke("get_attachments", { ids }),
  }),
  sweepAttachmentsMutation: () => ({
    mutationFn: (data: SweepAttachmentsData) => invoke("sweep_attachments", data),
  }),
  getConversationAttachmentQuery: (id: ConversationAttachment["id"]) => ({
    queryKey: queryKeys.conversationAttachments.detail(id),
    queryFn: async () => {
      const attachment = await invoke("get_conversation_attachment", { id });
      return attachment && { ...attachment, bytes: base64ToBytes(attachment.bytes) };
    },
  }),
  addConversationAttachmentMutation: () => ({
    mutationFn: (data: AddAttachmentData) =>
      invoke("add_conversation_attachment", { ...data, bytes: bytesToBase64(data.bytes) }),
  }),
  sweepConversationAttachmentsMutation: () => ({
    mutationFn: (data: SweepAttachmentsData) => invoke("sweep_conversation_attachments", data),
  }),
  getAIProfilesQuery: () => ({
    queryKey: queryKeys.ai.profiles(),
    queryFn: () => invoke("get_ai_profiles", null),
  }),
  addAIProfileMutation: () => ({
    // WHY: the contract returns the stored AIProfile, but `Queries` declares
    // `void` (no consumer reads the value) — the adapter drops it.
    mutationFn: async (data: AddAIProfileData) => {
      await invoke("add_ai_profile", data);
    },
  }),
  updateAIProfileMutation: () => ({
    mutationFn: async (data: UpdateAIProfileData) => {
      await invoke("update_ai_profile", data);
    },
  }),
  removeAIProfileMutation: () => ({
    mutationFn: (data: RemoveAIProfileData) => invoke("remove_ai_profile", data),
  }),
});
