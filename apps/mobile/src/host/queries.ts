import type { AddAIProfileData, RemoveAIProfileData, UpdateAIProfileData } from "@koloda/ai";
import type { DeleteConversationData, SetConversationData } from "@koloda/app";
import { queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type {
  AllowedSettings,
  PatchSettingsData,
  SetSettingsData,
  SetSettingsValuesData,
  SettingsName,
} from "@koloda/settings";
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
  UpdateEntryData,
  UpdateTemplateData,
} from "@koloda/srs";
import { base64ToBytes, bytesToBase64 } from "@koloda/native-host";
import type { QueryKey, QueryOptions } from "@tanstack/react-query";
import type { KolodaFacade } from "./facade";
import { command } from "./facade";
import { readDownloadPolicy, saveDownloadPolicy } from "./image-downloads";
import type { DownloadKind, ImagePolicy } from "./image-downloads";
import { createCardDraftStorage } from "./card-draft";
import type { CardDraftStorage } from "./card-draft";
import { appPreferences } from "./preferences";
import type { PreferencesStorage } from "./preferences";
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
  | "getDeckSubtreeTotalsQuery"
  | "updateTemplateMutation"
  | "addTemplateMutation"
  | "cloneTemplateMutation"
  | "deleteTemplateMutation"
  | "getTemplateDecksQuery"
  | "countNewCardsQuery"
  | "getReviewsQuery"
  | "addEntryMutation"
  | "addEntriesMutation"
  | "updateEntryMutation"
  | "deleteEntriesMutation"
  | "resetCardProgressMutation"
  | "resetCardsProgressMutation"
  | "setCardsDueDateMutation"
  | "setCardsSuspendedMutation"
  | "getLessonsQuery"
  | "getLessonDataQuery"
  | "submitLessonResultMutation"
  | "getSettingsQuery"
  | "setSettingsMutation"
  | "patchSettingsMutation"
  | "setSettingsValuesMutation"
  | "getTodayReviewTotalsQuery"
  | "getAIProfilesQuery"
  | "addAIProfileMutation"
  | "updateAIProfileMutation"
  | "removeAIProfileMutation"
  | "getConversationQuery"
  | "getConversationsQuery"
  | "setConversationMutation"
  | "deleteConversationMutation"
  | "getConversationAttachmentQuery"
  | "getAttachmentsQuery"
  | "addConversationAttachmentMutation"
  | "sweepAttachmentsMutation"
  | "sweepConversationAttachmentsMutation"
> & {
  // WHY: native images and players load from files, so the phone reads a card file of any kind as its stored file's
  // path, not as bytes.
  getAttachmentFileQuery: (id: Attachment["id"]) => QueryOptions<string | null> & { queryKey: QueryKey };
  // WHY: under a "When shown" policy the engine fetches only the attachments a shown card asks for; it ignores asks
  // under the other policies, which fetch every attachment of their kind anyway.
  requestImage: (id: Attachment["id"]) => void;
  downloadPolicy: {
    get: (kind: DownloadKind) => ImagePolicy;
    save: (kind: DownloadKind, policy: ImagePolicy) => Promise<void>;
  };
  cardDraft: CardDraftStorage;
  sync: MobileSyncQueries;
  // WHY: the `uuid` package cannot mint ids under Hermes, so the façade mints the ids a form adds.
  newId: () => string;
};

// WHY: `preferences` is a getter, so a test that reads no preference opens no preferences file.
export function createMobileQueries(
  facade: KolodaFacade,
  preferences: () => PreferencesStorage = appPreferences,
): MobileQueries {
  return {
    getDecksQuery: () => ({
      queryKey: queryKeys.decks.all(),
      queryFn: () => command(facade, "get_decks", null),
    }),
    getDeckQuery: (id: Deck["id"]) => ({
      queryKey: queryKeys.decks.detail(id),
      queryFn: () => command(facade, "get_deck", { id }),
    }),
    getDeckSubtreeTotalsQuery: (id: Deck["id"]) => ({
      queryKey: queryKeys.decks.subtreeTotals(id),
      queryFn: () => command(facade, "get_deck_subtree_totals", { id }),
    }),
    addDeckMutation: () => ({
      mutationFn: (data: InsertDeckData) => command(facade, "add_deck", data),
    }),
    updateDeckMutation: () => ({
      mutationFn: (data: UpdateDeckData) => command(facade, "update_deck", data),
    }),
    deleteDeckMutation: () => ({
      mutationFn: (data: DeleteDeckData) => command(facade, "delete_deck", data),
    }),
    getAlgorithmsQuery: () => ({
      queryKey: queryKeys.algorithms.all(),
      queryFn: () => command(facade, "get_algorithms", null),
    }),
    getAlgorithmQuery: (id: Algorithm["id"]) => ({
      queryKey: queryKeys.algorithms.detail(id),
      queryFn: () => command(facade, "get_algorithm", { id }),
    }),
    updateAlgorithmMutation: () => ({
      mutationFn: (data: UpdateAlgorithmData) => command(facade, "update_algorithm", data),
    }),
    addAlgorithmMutation: () => ({
      mutationFn: (data: InsertAlgorithmData) => command(facade, "add_algorithm", data),
    }),
    cloneAlgorithmMutation: () => ({
      mutationFn: (data: CloneAlgorithmData) => command(facade, "clone_algorithm", data),
    }),
    deleteAlgorithmMutation: () => ({
      mutationFn: (data: DeleteAlgorithmData) => command(facade, "delete_algorithm", data),
    }),
    getAlgorithmDecksQuery: (id: Algorithm["id"]) => ({
      queryKey: queryKeys.algorithms.decks(id),
      queryFn: () => command(facade, "get_algorithm_decks", { id }),
    }),
    getTemplatesQuery: () => ({
      queryKey: queryKeys.templates.all(),
      queryFn: () => command(facade, "get_templates", null),
    }),
    getCardsQuery: (params: GetCardsParams) => ({
      queryKey: queryKeys.cards.deck(params),
      queryFn: () => command(facade, "get_cards", params),
    }),
    getTemplateQuery: (id: Template["id"]) => ({
      queryKey: queryKeys.templates.detail(id),
      queryFn: () => command(facade, "get_template", { id }),
    }),
    updateTemplateMutation: () => ({
      mutationFn: (data: UpdateTemplateData) => command(facade, "update_template", data),
    }),
    addTemplateMutation: () => ({
      mutationFn: (data: InsertTemplateData) => command(facade, "add_template", data),
    }),
    cloneTemplateMutation: () => ({
      mutationFn: (data: CloneTemplateData) => command(facade, "clone_template", data),
    }),
    deleteTemplateMutation: () => ({
      mutationFn: (data: DeleteTemplateData) => command(facade, "delete_template", data),
    }),
    getTemplateDecksQuery: (id: Template["id"]) => ({
      queryKey: queryKeys.templates.decks(id),
      queryFn: () => command(facade, "get_template_decks", { id }),
    }),
    countNewCardsQuery: (data: CountNewCardsData) => ({
      queryKey: queryKeys.templates.newCards(data),
      queryFn: () => command(facade, "count_new_cards", data),
    }),
    addEntryMutation: () => ({
      mutationFn: (data: InsertEntryData) => command(facade, "add_entry", data),
    }),
    addEntriesMutation: () => ({
      mutationFn: (data: InsertEntryData[]) => command(facade, "add_entries", data),
    }),
    updateEntryMutation: () => ({
      mutationFn: (data: UpdateEntryData) => command(facade, "update_entry", data),
    }),
    deleteEntriesMutation: () => ({
      mutationFn: (data: DeleteEntriesData) => command(facade, "delete_entries", data),
    }),
    resetCardProgressMutation: () => ({
      mutationFn: (data: ResetCardProgressData) => command(facade, "reset_card_progress", data),
    }),
    setCardsDueDateMutation: () => ({
      mutationFn: (data: SetCardsDueDateData) => command(facade, "set_cards_due_date", data),
    }),
    setCardsSuspendedMutation: () => ({
      mutationFn: (data: SetCardsSuspendedData) => command(facade, "set_cards_suspended", data),
    }),
    resetCardsProgressMutation: () => ({
      mutationFn: (data: ResetCardsProgressData) => command(facade, "reset_cards_progress", data),
    }),
    getReviewsQuery: (params: GetReviewsData) => ({
      queryKey: queryKeys.reviews.card(params),
      queryFn: () => command(facade, "get_reviews", params),
    }),
    getSettingsQuery: <T extends SettingsName>(name: T) => ({
      queryKey: queryKeys.settings.detail(name),
      // WHY: the command returns any slice; `Queries` narrows the result to the requested `T`, as on desktop.
      queryFn: async () => (await command(facade, "get_settings", { name })) as AllowedSettings<T> | null,
    }),
    setSettingsMutation: <T extends SettingsName>() => ({
      mutationFn: async (data: SetSettingsData<T>) =>
        (await command(facade, "set_settings", data)) as AllowedSettings<T>,
    }),
    patchSettingsMutation: <T extends SettingsName>() => ({
      mutationFn: async (data: PatchSettingsData<T>) =>
        (await command(facade, "patch_settings", data)) as AllowedSettings<T>,
    }),
    setSettingsValuesMutation: () => ({
      mutationFn: (data: SetSettingsValuesData) => command(facade, "set_settings_values", data),
    }),
    getTodayReviewTotalsQuery: () => ({
      queryKey: queryKeys.lessons.todayReviewTotals(),
      queryFn: () => command(facade, "get_todays_review_totals", null),
    }),
    getLessonsQuery: (filters?: LessonFilters) => ({
      queryKey: queryKeys.lessons.all(filters),
      queryFn: () => command(facade, "get_lessons", { filters }),
    }),
    getLessonDataQuery: (params: GetLessonDataParams) => ({
      queryKey: queryKeys.lessons.data(params),
      queryFn: () => command(facade, "get_lesson_data", params),
    }),
    getConversationAttachmentQuery: (id: ConversationAttachment["id"]) => ({
      queryKey: queryKeys.conversationAttachments.detail(id),
      queryFn: async () => {
        const attachment = await command(facade, "get_conversation_attachment", { id });
        return attachment && { ...attachment, bytes: base64ToBytes(attachment.bytes) };
      },
    }),
    addConversationAttachmentMutation: () => ({
      mutationFn: (data: AddAttachmentData) =>
        command(facade, "add_conversation_attachment", { ...data, bytes: bytesToBase64(data.bytes) }),
    }),
    sweepAttachmentsMutation: () => ({
      mutationFn: (data: SweepAttachmentsData) => command(facade, "sweep_attachments", data),
    }),
    sweepConversationAttachmentsMutation: () => ({
      mutationFn: (data: SweepAttachmentsData) => command(facade, "sweep_conversation_attachments", data),
    }),
    getAIProfilesQuery: () => ({
      queryKey: queryKeys.ai.profiles(),
      queryFn: () => command(facade, "get_ai_profiles", null),
    }),
    // WHY: the command returns the stored profile, but `Queries` declares `void`, as desktop's adapter does.
    addAIProfileMutation: () => ({
      mutationFn: async (data: AddAIProfileData) => {
        await command(facade, "add_ai_profile", data);
      },
    }),
    updateAIProfileMutation: () => ({
      mutationFn: async (data: UpdateAIProfileData) => {
        await command(facade, "update_ai_profile", data);
      },
    }),
    removeAIProfileMutation: () => ({
      mutationFn: (data: RemoveAIProfileData) => command(facade, "remove_ai_profile", data),
    }),
    getConversationQuery: (id: string) => ({
      queryKey: queryKeys.conversations.detail(id),
      queryFn: () => command(facade, "get_conversation", { id }),
    }),
    getConversationsQuery: () => ({
      queryKey: queryKeys.conversations.all(),
      queryFn: () => command(facade, "get_conversations", null),
    }),
    setConversationMutation: () => ({
      mutationFn: (data: SetConversationData) => command(facade, "set_conversation", data),
    }),
    deleteConversationMutation: () => ({
      mutationFn: (data: DeleteConversationData) => command(facade, "delete_conversation", { id: data.id }),
    }),
    sync: createMobileSyncQueries(facade),
    newId: () => facade.newId(),
    getAttachmentsQuery: (ids: Attachment["id"][]) => ({
      queryKey: queryKeys.attachments.rows(ids),
      queryFn: () => command(facade, "get_attachments", { ids }),
    }),
    getAttachmentFileQuery: (id: Attachment["id"]) => ({
      queryKey: queryKeys.attachments.file(id),
      queryFn: async () => (await command(facade, "get_attachment_file", { id }))?.path ?? null,
      staleTime: Infinity,
    }),
    requestImage: (id: Attachment["id"]) => {
      // WHY: an ask the engine refuses leaves the alt text in place; the card asks again when it is next shown.
      try {
        facade.syncRequestImages([id]);
      } catch {}
    },
    downloadPolicy: {
      get: (kind: DownloadKind) => readDownloadPolicy(preferences(), kind),
      save: (kind: DownloadKind, policy: ImagePolicy) => saveDownloadPolicy(facade, preferences(), kind, policy),
    },
    cardDraft: createCardDraftStorage(preferences),
    submitLessonResultMutation: () => ({
      mutationFn: (data: LessonResultData) => command(facade, "submit_lesson_result", data),
    }),
  };
}
