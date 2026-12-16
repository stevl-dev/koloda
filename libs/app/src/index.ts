export {
  clearActiveConversationId,
  conversationHasTurns,
  conversationIsUnread,
  conversationListItemSchema,
  conversationRowSchema,
  getActiveConversationId,
  getLatestRunId,
  setActiveConversationId,
  toConversationListItem,
} from "./lib/conversations";
export type {
  Conversation,
  ConversationListItem,
  DeleteConversationData,
  SetConversationData,
} from "./lib/conversations";
export { optionalEntityNotesSchema, optionalProfileTitleSchema, requiredEntityTitleSchema } from "./lib/titles";
export { timestampsValidation, TIMESTAMP_FIELD_KEYS } from "./lib/db";
export type { Timestamps } from "./lib/db";
export { getAppPlatform } from "./lib/environment";
export {
  AppError,
  ERROR_MESSAGES,
  formatAppError,
  getAIHttpErrorMessageDescriptor,
  isAbortError,
  isAppError,
  throwKnownError,
  toFormErrors,
} from "./lib/error";
export type { ErrorCode, FormError, ZodIssue } from "./lib/error";
export {
  DEFAULT_HOTKEYS_SETTINGS,
  HOTKEYS_LABELS,
  HOTKEY_CATEGORY_LABELS,
  hotkeysSettingsValidation,
} from "./lib/settings-hotkeys";
export type { AppHotkeys, HotkeyCategory, HotkeyEntry, HotkeysSettings } from "./lib/settings-hotkeys";
export {
  DARK_THEMES,
  DEFAULT_INTERFACE_SETTINGS,
  LANGUAGES,
  LIGHT_THEMES,
  LOCALES,
  MOTION_SETTINGS,
  SCHEMES,
  getLanguageCode,
  interfaceSettingsValidation,
} from "./lib/settings-interface";
export type { DarkTheme, InterfaceSettings, LightTheme, MotionSetting, Scheme } from "./lib/settings-interface";
export {
  SEED_ALGORITHM_COMPLEX_ID,
  SEED_ALGORITHM_SIMPLE_ID,
  SEED_TEMPLATE_REVEAL_BACK_FIELD_ID,
  SEED_TEMPLATE_REVEAL_FRONT_FIELD_ID,
  SEED_TEMPLATE_REVEAL_ID,
  SEED_TEMPLATE_REVEAL_LAYOUT_ID,
  SEED_TEMPLATE_TYPE_BACK_FIELD_ID,
  SEED_TEMPLATE_TYPE_FRONT_FIELD_ID,
  SEED_TEMPLATE_TYPE_ID,
  SEED_TEMPLATE_TYPE_LAYOUT_ID,
} from "./lib/seed-ids";
export { LEARNING_DAILY_LIMIT_TYPES, calculateInitialLessonAmounts, remainingDailyLimitRoom } from "./lib/daily-limits";
export {
  DEFAULT_LEARNING_SETTINGS,
  isBucketOverDailyLimit,
  isFiniteDailyLimitOver,
  DEFAULT_DAY_STARTS_AT,
  learningSettingsValidation,
  parseDayStartsAt,
  resolvedLearningSettingsValidation,
  TYPED_ANSWER_DIFF_STYLES,
} from "./lib/settings-learning";
export type {
  LearningSettings,
  ResolvedLearningSettings,
  TypedAnswerDiffStyle,
  TypedAnswerSettings,
} from "./lib/settings-learning";
export {
  deepMerge,
  generateUUID,
  generateUuidv7,
  mintedUuidv7,
  mapObjectProperties,
  mapObjectPropertiesReverse,
  objectEntries,
} from "./lib/utility";
export type { DeepPartial, Modify, ObjectPropertiesMapping, UpdateData } from "./lib/utility";
export type {
  CreateSpaceData,
  ImportMode,
  IssuedPairing,
  JoinData,
  JoinedSpace,
  PreviewRequest,
  SpacePreview,
  SyncDevice,
  SyncHold,
  SyncState,
  SyncStatus,
  SyncStop,
} from "./lib/sync";
export { formatNumber } from "./lib/number-format";
export type { NumberFormatter } from "./lib/number-format";
export { getLearnedTodayProgress } from "./lib/learned-today-progress";
export { dateFnsLocale, formatTimestamp, timeFieldFormatOptions } from "./lib/timestamp-format";
export type { TimestampFormatter, TimestampKind } from "./lib/timestamp-format";
