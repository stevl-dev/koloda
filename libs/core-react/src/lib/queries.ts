import type { AddAIProfileData, AIProfile, RemoveAIProfileData, UpdateAIProfileData } from "@koloda/ai";
import type {
  AppError,
  Conversation,
  ConversationListItem,
  DeleteConversationData,
  SetConversationData,
} from "@koloda/app";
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
  AttachmentContent,
  Card,
  CardReviewTotals,
  CloneAlgorithmData,
  CloneTemplateData,
  ConversationAttachment,
  CountNewCardsData,
  ConversationAttachmentContent,
  Deck,
  DeckSubtreeTotals,
  DeckWithOnlyTitle,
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
  InsertEntriesResponse,
  InsertEntryData,
  Entry,
  InsertTemplateData,
  LessonsResult,
  LessonData,
  LessonFilters,
  LessonResultData,
  ResetCardProgressData,
  ResetCardsProgressData,
  SetCardsDueDateData,
  SetCardsSuspendedData,
  Review,
  Statistics,
  SweepAttachmentsData,
  Template,
  TodaysReviewTotals,
  UpdateAlgorithmData,
  UpdateDeckData,
  UpdateEntriesTagsData,
  UpdateEntryData,
  UpdateTemplateData,
} from "@koloda/srs";
import type { UseMutationOptions } from "@tanstack/react-query";
import type { QueryKey, QueryOptions } from "@tanstack/react-query";
import { atom } from "jotai";

export type AppQueryOptions<TData> = Omit<QueryOptions<TData>, "queryKey"> & { queryKey: QueryKey };

export type Queries = {
  getSettingsQuery: <T extends SettingsName>(name: T) => AppQueryOptions<AllowedSettings<T> | null>;
  setSettingsMutation: <T extends SettingsName>() => UseMutationOptions<
    AllowedSettings<T> | undefined,
    AppError,
    SetSettingsData<T>,
    unknown
  >;
  patchSettingsMutation: <T extends SettingsName>() => UseMutationOptions<
    AllowedSettings<T> | undefined,
    AppError,
    PatchSettingsData<T>,
    unknown
  >;
  setSettingsValuesMutation: () => UseMutationOptions<unknown[], AppError, SetSettingsValuesData, unknown>;
  getConversationQuery: (id: string) => AppQueryOptions<Conversation | null>;
  getConversationsQuery: () => AppQueryOptions<ConversationListItem[]>;
  setConversationMutation: () => UseMutationOptions<Conversation, AppError, SetConversationData, unknown>;
  deleteConversationMutation: () => UseMutationOptions<unknown, AppError, DeleteConversationData, unknown>;
  getAlgorithmsQuery: () => AppQueryOptions<Algorithm[]>;
  getAlgorithmQuery: (id: Algorithm["id"]) => AppQueryOptions<Algorithm | null>;
  addAlgorithmMutation: () => UseMutationOptions<Algorithm, AppError, InsertAlgorithmData, unknown>;
  cloneAlgorithmMutation: () => UseMutationOptions<Algorithm, AppError, CloneAlgorithmData, unknown>;
  updateAlgorithmMutation: () => UseMutationOptions<Algorithm, AppError, UpdateAlgorithmData, unknown>;
  deleteAlgorithmMutation: () => UseMutationOptions<unknown, AppError, DeleteAlgorithmData, unknown>;
  getAlgorithmDecksQuery: (id: Algorithm["id"]) => AppQueryOptions<DeckWithOnlyTitle[]>;
  getDecksQuery: () => AppQueryOptions<Deck[]>;
  getDeckQuery: (id: Deck["id"]) => AppQueryOptions<Deck | null>;
  getDeckSubtreeTotalsQuery: (id: Deck["id"]) => AppQueryOptions<DeckSubtreeTotals>;
  addDeckMutation: () => UseMutationOptions<Deck, AppError, InsertDeckData, unknown>;
  updateDeckMutation: () => UseMutationOptions<Deck, AppError, UpdateDeckData, unknown>;
  deleteDeckMutation: () => UseMutationOptions<unknown, AppError, DeleteDeckData, unknown>;
  getTemplatesQuery: () => AppQueryOptions<Template[]>;
  getTemplateQuery: (id: Template["id"]) => AppQueryOptions<Template | null>;
  addTemplateMutation: () => UseMutationOptions<Template, AppError, InsertTemplateData, unknown>;
  cloneTemplateMutation: () => UseMutationOptions<Template, AppError, CloneTemplateData, unknown>;
  updateTemplateMutation: () => UseMutationOptions<Template, AppError, UpdateTemplateData, unknown>;
  deleteTemplateMutation: () => UseMutationOptions<unknown, AppError, DeleteTemplateData, unknown>;
  getTemplateDecksQuery: (id: Template["id"]) => AppQueryOptions<DeckWithOnlyTitle[]>;
  countNewCardsQuery: (data: CountNewCardsData) => AppQueryOptions<number>;
  getCardsQuery: (params: GetCardsParams) => AppQueryOptions<Card[]>;
  addEntryMutation: () => UseMutationOptions<Entry, AppError, InsertEntryData, unknown>;
  addEntriesMutation: () => UseMutationOptions<InsertEntriesResponse, AppError, InsertEntryData[], unknown>;
  updateEntryMutation: () => UseMutationOptions<Entry, AppError, UpdateEntryData, unknown>;
  deleteEntriesMutation: () => UseMutationOptions<unknown, AppError, DeleteEntriesData, unknown>;
  updateEntriesTagsMutation: () => UseMutationOptions<unknown, AppError, UpdateEntriesTagsData, unknown>;
  getTagsQuery: () => AppQueryOptions<string[]>;
  resetCardProgressMutation: () => UseMutationOptions<unknown, AppError, ResetCardProgressData, unknown>;
  resetCardsProgressMutation: () => UseMutationOptions<unknown, AppError, ResetCardsProgressData, unknown>;
  setCardsDueDateMutation: () => UseMutationOptions<unknown, AppError, SetCardsDueDateData, unknown>;
  setCardsSuspendedMutation: () => UseMutationOptions<unknown, AppError, SetCardsSuspendedData, unknown>;
  getLessonsQuery: (filters?: LessonFilters) => AppQueryOptions<LessonsResult>;
  getTodayReviewTotalsQuery: () => AppQueryOptions<TodaysReviewTotals>;
  getStatisticsQuery: (data: GetStatisticsData) => AppQueryOptions<Statistics>;
  getLessonDataQuery: (params: GetLessonDataParams) => AppQueryOptions<LessonData | null>;
  submitLessonResultMutation: () => UseMutationOptions<void, AppError, LessonResultData, unknown>;
  getReviewsQuery: (data: GetReviewsData) => AppQueryOptions<Review[]>;
  getCardReviewTotalsQuery: (params: GetCardsParams) => AppQueryOptions<CardReviewTotals[]>;
  // INVARIANT: set only by a host whose renderer loads image bytes, the web demo; the desktop app serves every
  // attachment by `cardMediaUrlAtom`.
  getAttachmentQuery?: (id: Attachment["id"]) => AppQueryOptions<AttachmentContent | null>;
  getAttachmentsQuery: (ids: Attachment["id"][]) => AppQueryOptions<Attachment[]>;
  // INVARIANT: set only by a host whose renderer stores images from their bytes, the web demo; the desktop app
  // sends every card file to main (`addMediaFileAtom`).
  addAttachmentMutation?: () => UseMutationOptions<Attachment, AppError, AddAttachmentData, unknown>;
  sweepAttachmentsMutation: () => UseMutationOptions<void, AppError, SweepAttachmentsData, unknown>;
  getConversationAttachmentQuery: (
    id: ConversationAttachment["id"],
  ) => AppQueryOptions<ConversationAttachmentContent | null>;
  addConversationAttachmentMutation: () => UseMutationOptions<
    ConversationAttachment,
    AppError,
    AddAttachmentData,
    unknown
  >;
  sweepConversationAttachmentsMutation: () => UseMutationOptions<void, AppError, SweepAttachmentsData, unknown>;
  addAIProfileMutation: () => UseMutationOptions<void, AppError, AddAIProfileData, unknown>;
  updateAIProfileMutation: () => UseMutationOptions<void, AppError, UpdateAIProfileData, unknown>;
  removeAIProfileMutation: () => UseMutationOptions<void, AppError, RemoveAIProfileData, unknown>;
  getAIProfilesQuery: () => AppQueryOptions<AIProfile[]>;
};

// INVARIANT: every host sets this before the first render, so readers never see the empty value.
// WHY: typed as `Queries`, not `null!`: `never` fits Jotai's read-function overload and makes a read-only atom.
export const queriesAtom = atom(null as unknown as Queries);
