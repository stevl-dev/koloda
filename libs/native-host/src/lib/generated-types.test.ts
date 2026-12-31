/**
 * Holds the TS types generated from Rust (`src/generated`) in step with the Zod domain types of the same name, and
 * the generated results' timestamps in step with `fromWire`. Both checks run under `tsc -b`, not at test time.
 *
 * A twin may carry another name (`SetConversationInput` ↔ `SetConversationData`). A generated type without a twin here
 * is nested in a checked one (`TemplateLayoutItem`, `LessonAlgorithm`), or exists only at the host boundary (`IdArgs`,
 * `ConversationAttachmentContent`).
 */
import type { TIMESTAMP_FIELD_KEYS } from "@koloda/app/db";
import { expectTypeOf, it } from "vitest";
import type {
  AddAIProfileData as ZAddProfileData,
  AIProfile as ZAIProfile,
  AISecrets as ZAISecrets,
  RemoveAIProfileData as ZRemoveProfileData,
  UpdateAIProfileData as ZUpdateProfileData,
} from "@koloda/ai";
import type {
  Conversation as ZConversation,
  ConversationListItem as ZConversationListItem,
  SetConversationData as ZSetConversationData,
} from "@koloda/app";
import type { SetSettingsValuesData as ZSetSettingsValuesData, SettingsName as ZSettingsName } from "@koloda/settings";
import type {
  Algorithm as ZAlgorithm,
  AlgorithmFitScores as ZAlgorithmFitScores,
  AlgorithmFSRS as ZAlgorithmFSRS,
  AlgorithmOptimization as ZAlgorithmOptimization,
  ApplyAlgorithmOptimizationData as ZApplyAlgorithmOptimizationData,
  Attachment as ZAttachment,
  Card as ZCard,
  CardReviewTotals as ZCardReviewTotals,
  CloneAlgorithmData as ZCloneAlgorithmData,
  CloneTemplateData as ZCloneTemplateData,
  CountNewCardsData as ZCountNewCardsData,
  ConversationAttachment as ZConversationAttachment,
  Deck as ZDeck,
  DeckSubtreeTotals as ZDeckSubtreeTotals,
  DeckWithOnlyTitle as ZDeckWithOnlyTitle,
  DeleteAlgorithmData as ZDeleteAlgorithmData,
  DeleteEntriesData as ZDeleteEntriesData,
  Entry as ZEntry,
  DeleteDeckData as ZDeleteDeckData,
  DeleteTemplateData as ZDeleteTemplateData,
  GetCardsParams as ZGetCardsParams,
  GetLessonDataParams as ZGetLessonDataParams,
  GetReviewsData as ZGetReviewsData,
  GetStatisticsData as ZGetStatisticsData,
  InsertAlgorithmData as ZInsertAlgorithmData,
  InsertEntryData as ZInsertEntryData,
  InsertDeckData as ZInsertDeckData,
  InsertEntriesItemError as ZInsertEntriesItemError,
  InsertEntriesResponse as ZInsertEntriesResponse,
  InsertReviewData as ZInsertReviewData,
  InsertTemplateData as ZInsertTemplateData,
  LessonAmounts as ZLessonAmounts,
  LessonData as ZLessonData,
  LessonDeck as ZLessonDeck,
  LessonFilters as ZLessonFilters,
  LessonResultData as ZLessonResultData,
  LessonTemplate as ZLessonTemplate,
  LessonTemplateLayoutItem as ZLessonTemplateLayoutItem,
  LessonsResult as ZLessonsResult,
  ResetCardProgressData as ZResetCardProgressData,
  ResetCardsProgressData as ZResetCardsProgressData,
  SetCardsDueDateData as ZSetCardsDueDateData,
  Review as ZReview,
  Statistics as ZStatistics,
  StatisticsAddedDay as ZStatisticsAddedDay,
  StatisticsAlgorithm as ZStatisticsAlgorithm,
  StatisticsCards as ZStatisticsCards,
  StatisticsDay as ZStatisticsDay,
  StatisticsForecastDay as ZStatisticsForecastDay,
  StatisticsHour as ZStatisticsHour,
  StatisticsReviewCard as ZStatisticsReviewCard,
  SweepAttachmentsData as ZSweepAttachmentsData,
  Template as ZTemplate,
  TemplateField as ZTemplateField,
  TodaysReviewTotals as ZTodaysReviewTotals,
  UpdateAlgorithmData as ZUpdateAlgorithmData,
  UpdateAlgorithmValues as ZUpdateAlgorithmValues,
  UpdateCardProgress as ZUpdateCardProgress,
  UpdateEntriesTagsData as ZUpdateEntriesTagsData,
  UpdateEntryData as ZUpdateEntryData,
  UpdateEntryValues as ZUpdateEntryValues,
  UpdateDeckData as ZUpdateDeckData,
  UpdateDeckValues as ZUpdateDeckValues,
  UpdateTemplateData as ZUpdateTemplateData,
  UpdateTemplateValues as ZUpdateTemplateValues,
} from "@koloda/srs";
import type { AIProfile as GAIProfile } from "../generated/AIProfile";
import type { AISecrets as GAISecrets } from "../generated/AISecrets";
import type { Algorithm as GAlgorithm } from "../generated/Algorithm";
import type { AlgorithmFSRS as GAlgorithmFSRS } from "../generated/AlgorithmFSRS";
import type { ApplyAlgorithmOptimizationData as GApplyAlgorithmOptimizationData } from "../generated/ApplyAlgorithmOptimizationData";
import type { Attachment as GAttachment } from "../generated/Attachment";
import type { Card as GCard } from "../generated/Card";
import type { CardReviewTotals as GCardReviewTotals } from "../generated/CardReviewTotals";
import type { CloneAlgorithmData as GCloneAlgorithmData } from "../generated/CloneAlgorithmData";
import type { CloneTemplateData as GCloneTemplateData } from "../generated/CloneTemplateData";
import type { CountNewCardsData as GCountNewCardsData } from "../generated/CountNewCardsData";
import type { Conversation as GConversation } from "../generated/Conversation";
import type { Deck as GDeck } from "../generated/Deck";
import type { FitScores as GFitScores } from "../generated/FitScores";
import type { OptimizationOutcome as GOptimizationOutcome } from "../generated/OptimizationOutcome";
import type { DeleteAlgorithmData as GDeleteAlgorithmData } from "../generated/DeleteAlgorithmData";
import type { DeleteEntriesData as GDeleteEntriesData } from "../generated/DeleteEntriesData";
import type { Entry as GEntry } from "../generated/Entry";
import type { DeleteDeckData as GDeleteDeckData } from "../generated/DeleteDeckData";
import type { DeleteTemplateData as GDeleteTemplateData } from "../generated/DeleteTemplateData";
import type { GetLessonDataParams as GGetLessonDataParams } from "../generated/GetLessonDataParams";
import type { GetReviewsData as GGetReviewsData } from "../generated/GetReviewsData";
import type { GetStatisticsData as GGetStatisticsData } from "../generated/GetStatisticsData";
import type { InsertAlgorithmData as GInsertAlgorithmData } from "../generated/InsertAlgorithmData";
import type { InsertEntryData as GInsertEntryData } from "../generated/InsertEntryData";
import type { InsertDeckData as GInsertDeckData } from "../generated/InsertDeckData";
import type { InsertReviewData as GInsertReviewData } from "../generated/InsertReviewData";
import type { InsertTemplateData as GInsertTemplateData } from "../generated/InsertTemplateData";
import type { LessonAmounts as GLessonAmounts } from "../generated/LessonAmounts";
import type { LessonData as GLessonData } from "../generated/LessonData";
import type { LessonDeck as GLessonDeck } from "../generated/LessonDeck";
import type { LessonFilters as GLessonFilters } from "../generated/LessonFilters";
import type { LessonResultData as GLessonResultData } from "../generated/LessonResultData";
import type { LessonTemplate as GLessonTemplate } from "../generated/LessonTemplate";
import type { LessonTemplateLayoutItem as GLessonTemplateLayoutItem } from "../generated/LessonTemplateLayoutItem";
import type { LessonsResult as GLessonsResult } from "../generated/LessonsResult";
import type { ResetCardProgressData as GResetCardProgressData } from "../generated/ResetCardProgressData";
import type { Review as GReview } from "../generated/Review";
import type { SetSettingsValuesData as GSetSettingsValuesData } from "../generated/SetSettingsValuesData";
import type { SettingsName as GSettingsName } from "../generated/SettingsName";
import type { Statistics as GStatistics } from "../generated/Statistics";
import type { StatisticsAddedDay as GStatisticsAddedDay } from "../generated/StatisticsAddedDay";
import type { StatisticsAlgorithm as GStatisticsAlgorithm } from "../generated/StatisticsAlgorithm";
import type { StatisticsCards as GStatisticsCards } from "../generated/StatisticsCards";
import type { StatisticsDay as GStatisticsDay } from "../generated/StatisticsDay";
import type { StatisticsForecastDay as GStatisticsForecastDay } from "../generated/StatisticsForecastDay";
import type { StatisticsHour as GStatisticsHour } from "../generated/StatisticsHour";
import type { StatisticsReviewCard as GStatisticsReviewCard } from "../generated/StatisticsReviewCard";
import type { SweepAttachmentsData as GSweepAttachmentsData } from "../generated/SweepAttachmentsData";
import type { Template as GTemplate } from "../generated/Template";
import type { TemplateField as GTemplateField } from "../generated/TemplateField";
import type { TodaysReviewTotals as GTodaysReviewTotals } from "../generated/TodaysReviewTotals";
import type { UpdateAlgorithmData as GUpdateAlgorithmData } from "../generated/UpdateAlgorithmData";
import type { UpdateAlgorithmValues as GUpdateAlgorithmValues } from "../generated/UpdateAlgorithmValues";
import type { UpdateCardProgress as GUpdateCardProgress } from "../generated/UpdateCardProgress";
import type { UpdateEntryData as GUpdateEntryData } from "../generated/UpdateEntryData";
import type { UpdateEntryValues as GUpdateEntryValues } from "../generated/UpdateEntryValues";
import type { UpdateDeckData as GUpdateDeckData } from "../generated/UpdateDeckData";
import type { UpdateDeckValues as GUpdateDeckValues } from "../generated/UpdateDeckValues";
import type { UpdateTemplateData as GUpdateTemplateData } from "../generated/UpdateTemplateData";
import type { UpdateTemplateValues as GUpdateTemplateValues } from "../generated/UpdateTemplateValues";
import type { AddProfileData as GAddProfileData } from "../generated/AddProfileData";
import type { RemoveProfileData as GRemoveProfileData } from "../generated/RemoveProfileData";
import type { UpdateProfileData as GUpdateProfileData } from "../generated/UpdateProfileData";
import type { GetCardsParams as GGetCardsParams } from "../generated/GetCardsParams";
import type { ConversationAttachment as GConversationAttachment } from "../generated/ConversationAttachment";
import type { HostCommands } from "../generated/HostCommands";
import type { AddEntriesItemError as GAddEntriesItemError } from "../generated/AddEntriesItemError";
import type { AddEntriesItemResult as GAddEntriesItemResult } from "../generated/AddEntriesItemResult";
import type { AlgorithmDeck as GAlgorithmDeck } from "../generated/AlgorithmDeck";
import type { ConversationListItem as GConversationListItem } from "../generated/ConversationListItem";
import type { DeckSubtreeTotals as GDeckSubtreeTotals } from "../generated/DeckSubtreeTotals";
import type { ResetCardsProgressData as GResetCardsProgressData } from "../generated/ResetCardsProgressData";
import type { SetCardsDueDateData as GSetCardsDueDateData } from "../generated/SetCardsDueDateData";
import type { SetConversationInput as GSetConversationInput } from "../generated/SetConversationInput";
import type { TemplateDeck as GTemplateDeck } from "../generated/TemplateDeck";
import type { UpdateEntriesTagsData as GUpdateEntriesTagsData } from "../generated/UpdateEntriesTagsData";
import type { JsonValue } from "../generated/serde_json/JsonValue";

// WHY: `k?: T` and `k: T | undefined` are one JSON shape, since `toWire` drops `undefined`; Zod outputs the second
// for an optional preprocessed field. `null` stays distinct from a missing key.
type Json<T> = T extends Date
  ? T
  : T extends readonly unknown[]
    ? { [I in keyof T]: Json<T[I]> }
    : T extends object
      ? Flat<
          { [K in keyof T as undefined extends T[K] ? K : never]?: Json<Exclude<T[K], undefined>> } & {
            [K in keyof T as undefined extends T[K] ? never : K]: Json<T[K]>;
          }
        >
      : T;
type Flat<T> = { [K in keyof T]: T[K] };

// WHY: a bare `A extends B` constraint; `expectTypeOf().toExtend()` reports discriminated unions as mismatched.
function assignable<_A extends B, B>() {}

/** Keys, at any depth, whose value is a `Date`. */
// WHY: opaque JSON holds no `Date`, and recursing into the recursive `JsonValue` never ends.
type DateKeys<T> = [NonNullable<JsonValue>] extends [T] ? never : DateKeysOf<T>;
type DateKeysOf<T> = T extends readonly (infer E)[]
  ? DateKeys<E>
  : T extends object
    ? { [K in keyof T]-?: ([NonNullable<T[K]>] extends [Date] ? K : never) | DateKeys<NonNullable<T[K]>> }[keyof T]
    : never;

type TimestampKey = (typeof TIMESTAMP_FIELD_KEYS)[number];

it("normalizes optional keys and keeps null distinct", () => {
  assignable<Json<{ a?: string }>, Json<{ a: string | undefined }>>();
  assignable<Json<{ a: string | undefined }>, Json<{ a?: string }>>();
  // @ts-expect-error — `null` is not a missing key.
  assignable<Json<{ a: string | null }>, Json<{ a?: string }>>();
  expectTypeOf<DateKeys<GCard>>().toEqualTypeOf<"createdAt" | "dueAt" | "lastReviewedAt" | "updatedAt">();
});

// Each generated type matches its Zod twin both ways. Type-only: tsc checks these calls, which do nothing at run time.
assignable<Json<GAddProfileData>, Json<ZAddProfileData>>();
assignable<Json<ZAddProfileData>, Json<GAddProfileData>>();
assignable<Json<GCardReviewTotals>, Json<ZCardReviewTotals>>();
assignable<Json<ZCardReviewTotals>, Json<GCardReviewTotals>>();
assignable<Json<GGetCardsParams>, Json<ZGetCardsParams>>();
assignable<Json<ZGetCardsParams>, Json<GGetCardsParams>>();
assignable<Json<GRemoveProfileData>, Json<ZRemoveProfileData>>();
assignable<Json<ZRemoveProfileData>, Json<GRemoveProfileData>>();
assignable<Json<GUpdateProfileData>, Json<ZUpdateProfileData>>();
assignable<Json<ZUpdateProfileData>, Json<GUpdateProfileData>>();
assignable<Json<GConversationAttachment>, Json<ZConversationAttachment>>();
assignable<Json<ZConversationAttachment>, Json<GConversationAttachment>>();
assignable<Json<GAIProfile>, Json<ZAIProfile>>();
assignable<Json<ZAIProfile>, Json<GAIProfile>>();
assignable<Json<GAISecrets>, Json<ZAISecrets>>();
assignable<Json<ZAISecrets>, Json<GAISecrets>>();
assignable<Json<GAlgorithm>, Json<ZAlgorithm>>();
assignable<Json<ZAlgorithm>, Json<GAlgorithm>>();
assignable<Json<GAlgorithmFSRS>, Json<ZAlgorithmFSRS>>();
assignable<Json<ZAlgorithmFSRS>, Json<GAlgorithmFSRS>>();
assignable<Json<GApplyAlgorithmOptimizationData>, Json<ZApplyAlgorithmOptimizationData>>();
assignable<Json<ZApplyAlgorithmOptimizationData>, Json<GApplyAlgorithmOptimizationData>>();
assignable<Json<GFitScores>, Json<ZAlgorithmFitScores>>();
assignable<Json<ZAlgorithmFitScores>, Json<GFitScores>>();
assignable<Json<GOptimizationOutcome>, Json<ZAlgorithmOptimization>>();
assignable<Json<ZAlgorithmOptimization>, Json<GOptimizationOutcome>>();
assignable<Json<GAttachment>, Json<ZAttachment>>();
assignable<Json<ZAttachment>, Json<GAttachment>>();
assignable<Json<GCard>, Json<ZCard>>();
assignable<Json<ZCard>, Json<GCard>>();
assignable<Json<GCloneAlgorithmData>, Json<ZCloneAlgorithmData>>();
assignable<Json<ZCloneAlgorithmData>, Json<GCloneAlgorithmData>>();
assignable<Json<GCloneTemplateData>, Json<ZCloneTemplateData>>();
assignable<Json<ZCloneTemplateData>, Json<GCloneTemplateData>>();
assignable<Json<GCountNewCardsData>, Json<ZCountNewCardsData>>();
assignable<Json<ZCountNewCardsData>, Json<GCountNewCardsData>>();
assignable<Json<GConversation>, Json<ZConversation>>();
assignable<Json<ZConversation>, Json<GConversation>>();
assignable<Json<GDeck>, Json<ZDeck>>();
assignable<Json<ZDeck>, Json<GDeck>>();
assignable<Json<GDeleteAlgorithmData>, Json<ZDeleteAlgorithmData>>();
assignable<Json<ZDeleteAlgorithmData>, Json<GDeleteAlgorithmData>>();
assignable<Json<GDeleteEntriesData>, Json<ZDeleteEntriesData>>();
assignable<Json<ZDeleteEntriesData>, Json<GDeleteEntriesData>>();
assignable<Json<GEntry>, Json<ZEntry>>();
assignable<Json<ZEntry>, Json<GEntry>>();
assignable<Json<GDeleteDeckData>, Json<ZDeleteDeckData>>();
assignable<Json<ZDeleteDeckData>, Json<GDeleteDeckData>>();
assignable<Json<GDeleteTemplateData>, Json<ZDeleteTemplateData>>();
assignable<Json<ZDeleteTemplateData>, Json<GDeleteTemplateData>>();
assignable<Json<GGetLessonDataParams>, Json<ZGetLessonDataParams>>();
assignable<Json<ZGetLessonDataParams>, Json<GGetLessonDataParams>>();
assignable<Json<GGetReviewsData>, Json<ZGetReviewsData>>();
assignable<Json<ZGetReviewsData>, Json<GGetReviewsData>>();
assignable<Json<GGetStatisticsData>, Json<ZGetStatisticsData>>();
assignable<Json<ZGetStatisticsData>, Json<GGetStatisticsData>>();
assignable<Json<GInsertAlgorithmData>, Json<ZInsertAlgorithmData>>();
assignable<Json<ZInsertAlgorithmData>, Json<GInsertAlgorithmData>>();
assignable<Json<GInsertEntryData>, Json<ZInsertEntryData>>();
assignable<Json<ZInsertEntryData>, Json<GInsertEntryData>>();
assignable<Json<GInsertDeckData>, Json<ZInsertDeckData>>();
assignable<Json<ZInsertDeckData>, Json<GInsertDeckData>>();
assignable<Json<GInsertReviewData>, Json<ZInsertReviewData>>();
assignable<Json<ZInsertReviewData>, Json<GInsertReviewData>>();
assignable<Json<GInsertTemplateData>, Json<ZInsertTemplateData>>();
assignable<Json<ZInsertTemplateData>, Json<GInsertTemplateData>>();
assignable<Json<GLessonAmounts>, Json<ZLessonAmounts>>();
assignable<Json<ZLessonAmounts>, Json<GLessonAmounts>>();
assignable<Json<GLessonData>, Json<ZLessonData>>();
assignable<Json<ZLessonData>, Json<GLessonData>>();
assignable<Json<GLessonDeck>, Json<ZLessonDeck>>();
assignable<Json<ZLessonDeck>, Json<GLessonDeck>>();
assignable<Json<GLessonFilters>, Json<ZLessonFilters>>();
assignable<Json<ZLessonFilters>, Json<GLessonFilters>>();
assignable<Json<GLessonResultData>, Json<ZLessonResultData>>();
assignable<Json<ZLessonResultData>, Json<GLessonResultData>>();
assignable<Json<GLessonTemplate>, Json<ZLessonTemplate>>();
assignable<Json<ZLessonTemplate>, Json<GLessonTemplate>>();
assignable<Json<GLessonTemplateLayoutItem>, Json<ZLessonTemplateLayoutItem>>();
assignable<Json<ZLessonTemplateLayoutItem>, Json<GLessonTemplateLayoutItem>>();
assignable<Json<GLessonsResult>, Json<ZLessonsResult>>();
assignable<Json<ZLessonsResult>, Json<GLessonsResult>>();
assignable<Json<GResetCardProgressData>, Json<ZResetCardProgressData>>();
assignable<Json<ZResetCardProgressData>, Json<GResetCardProgressData>>();
assignable<Json<GReview>, Json<ZReview>>();
assignable<Json<ZReview>, Json<GReview>>();
assignable<Json<GSettingsName>, Json<ZSettingsName>>();
assignable<Json<ZSettingsName>, Json<GSettingsName>>();
assignable<Json<GSetSettingsValuesData>, Json<ZSetSettingsValuesData>>();
assignable<Json<ZSetSettingsValuesData>, Json<GSetSettingsValuesData>>();
assignable<Json<GStatistics>, Json<ZStatistics>>();
assignable<Json<ZStatistics>, Json<GStatistics>>();
assignable<Json<GStatisticsCards>, Json<ZStatisticsCards>>();
assignable<Json<ZStatisticsCards>, Json<GStatisticsCards>>();
assignable<Json<GStatisticsDay>, Json<ZStatisticsDay>>();
assignable<Json<ZStatisticsDay>, Json<GStatisticsDay>>();
assignable<Json<GStatisticsForecastDay>, Json<ZStatisticsForecastDay>>();
assignable<Json<ZStatisticsForecastDay>, Json<GStatisticsForecastDay>>();
assignable<Json<GStatisticsAddedDay>, Json<ZStatisticsAddedDay>>();
assignable<Json<ZStatisticsAddedDay>, Json<GStatisticsAddedDay>>();
assignable<Json<GStatisticsHour>, Json<ZStatisticsHour>>();
assignable<Json<ZStatisticsHour>, Json<GStatisticsHour>>();
assignable<Json<GStatisticsReviewCard>, Json<ZStatisticsReviewCard>>();
assignable<Json<ZStatisticsReviewCard>, Json<GStatisticsReviewCard>>();
assignable<Json<GStatisticsAlgorithm>, Json<ZStatisticsAlgorithm>>();
assignable<Json<ZStatisticsAlgorithm>, Json<GStatisticsAlgorithm>>();
assignable<Json<GSweepAttachmentsData>, Json<ZSweepAttachmentsData>>();
assignable<Json<ZSweepAttachmentsData>, Json<GSweepAttachmentsData>>();
assignable<Json<GTemplate>, Json<ZTemplate>>();
assignable<Json<ZTemplate>, Json<GTemplate>>();
assignable<Json<GTemplateField>, Json<ZTemplateField>>();
assignable<Json<ZTemplateField>, Json<GTemplateField>>();
assignable<Json<GTodaysReviewTotals>, Json<ZTodaysReviewTotals>>();
assignable<Json<ZTodaysReviewTotals>, Json<GTodaysReviewTotals>>();
assignable<Json<GUpdateAlgorithmData>, Json<ZUpdateAlgorithmData>>();
assignable<Json<ZUpdateAlgorithmData>, Json<GUpdateAlgorithmData>>();
assignable<Json<GUpdateAlgorithmValues>, Json<ZUpdateAlgorithmValues>>();
assignable<Json<ZUpdateAlgorithmValues>, Json<GUpdateAlgorithmValues>>();
assignable<Json<GUpdateCardProgress>, Json<ZUpdateCardProgress>>();
assignable<Json<ZUpdateCardProgress>, Json<GUpdateCardProgress>>();
assignable<Json<GUpdateEntryData>, Json<ZUpdateEntryData>>();
assignable<Json<ZUpdateEntryData>, Json<GUpdateEntryData>>();
assignable<Json<GUpdateEntryValues>, Json<ZUpdateEntryValues>>();
assignable<Json<ZUpdateEntryValues>, Json<GUpdateEntryValues>>();
assignable<Json<GUpdateDeckData>, Json<ZUpdateDeckData>>();
assignable<Json<ZUpdateDeckData>, Json<GUpdateDeckData>>();
assignable<Json<GUpdateDeckValues>, Json<ZUpdateDeckValues>>();
assignable<Json<ZUpdateDeckValues>, Json<GUpdateDeckValues>>();
assignable<Json<GUpdateTemplateData>, Json<ZUpdateTemplateData>>();
assignable<Json<ZUpdateTemplateData>, Json<GUpdateTemplateData>>();
assignable<Json<GUpdateTemplateValues>, Json<ZUpdateTemplateValues>>();
assignable<Json<ZUpdateTemplateValues>, Json<GUpdateTemplateValues>>();
assignable<Json<GAddEntriesItemError>, Json<ZInsertEntriesItemError>>();
assignable<Json<ZInsertEntriesItemError>, Json<GAddEntriesItemError>>();
assignable<Json<GAddEntriesItemResult>, Json<ZInsertEntriesResponse[number]>>();
assignable<Json<ZInsertEntriesResponse[number]>, Json<GAddEntriesItemResult>>();
assignable<Json<GAlgorithmDeck>, Json<ZDeckWithOnlyTitle>>();
assignable<Json<ZDeckWithOnlyTitle>, Json<GAlgorithmDeck>>();
assignable<Json<GConversationListItem>, Json<ZConversationListItem>>();
assignable<Json<ZConversationListItem>, Json<GConversationListItem>>();
assignable<Json<GDeckSubtreeTotals>, Json<ZDeckSubtreeTotals>>();
assignable<Json<ZDeckSubtreeTotals>, Json<GDeckSubtreeTotals>>();
assignable<Json<GResetCardsProgressData>, Json<ZResetCardsProgressData>>();
assignable<Json<ZResetCardsProgressData>, Json<GResetCardsProgressData>>();
assignable<Json<GSetCardsDueDateData>, Json<ZSetCardsDueDateData>>();
assignable<Json<ZSetCardsDueDateData>, Json<GSetCardsDueDateData>>();
assignable<Json<GSetConversationInput>, Json<ZSetConversationData>>();
assignable<Json<ZSetConversationData>, Json<GSetConversationInput>>();
assignable<Json<GTemplateDeck>, Json<ZDeckWithOnlyTitle>>();
assignable<Json<ZDeckWithOnlyTitle>, Json<GTemplateDeck>>();
assignable<Json<GUpdateEntriesTagsData>, Json<ZUpdateEntriesTagsData>>();
assignable<Json<ZUpdateEntriesTagsData>, Json<GUpdateEntriesTagsData>>();

// WHY: `fromWire` revives a timestamp only under `TIMESTAMP_FIELD_KEYS`; a `Date` under another key would reach JS as a string.
it("keeps every Date in a command result under a timestamp key", () => {
  expectTypeOf<Exclude<DateKeys<HostCommands[keyof HostCommands]["result"]>, TimestampKey>>().toBeNever();
});
