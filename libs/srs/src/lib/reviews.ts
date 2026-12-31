import { parseDayStartsAt } from "@koloda/app";
import { LEARNING_DAILY_LIMIT_TYPES, isBucketOverDailyLimit, isFiniteDailyLimitOver } from "@koloda/app";
import type { ResolvedLearningSettings } from "@koloda/app";
import { z } from "zod";
import type { FSRSRevlog } from "./algorithms-fsrs";
import { cardValidation } from "./cards";
import type { Card } from "./cards";
import type { LessonType } from "./lessons";
import type { ProgressFieldValues } from "./progress";
import {
  RATING_NONE,
  REVIEWS_PROGRESS_FIELD_CODES,
  validateProgressFields,
  validateReviewRating,
  validateReviewTime,
} from "./progress";

type ReviewRefinementValues = ProgressFieldValues & {
  rating: number;
  time: number;
};

// INVARIANT: no zod defaults — a missing key must reject the way serde does on desktop
// `Review` / `InsertReviewData`. Card scheduling fields stay defaulted (`./cards`).
const reviewFieldsSchema = z.object({
  id: z.uuid(),
  cardId: cardValidation.shape.id,
  rating: z.int(),
  state: z.int(),
  // INVARIANT: required — ts-fsrs always supplies the pre-review `dueAt`. Twin of desktop `i64`.
  // Card `dueAt` stays optional.
  dueAt: z.date(),
  lastReviewedAt: z.date().nullable(),
  reviewedAt: z.date(),
  stability: z.number(),
  stabilityFast: z.number(),
  difficulty: z.number(),
  scheduledDays: z.number(),
  learningSteps: z.int(),
  time: z.int(),
  isIgnored: z.boolean(),
  createdAt: z.date(),
});

function refineReviewProgress(data: ReviewRefinementValues, ctx: z.RefinementCtx) {
  validateProgressFields(data, REVIEWS_PROGRESS_FIELD_CODES, ctx);
  validateReviewTime(data.time, ctx);
}

function refineReview(data: ReviewRefinementValues, ctx: z.RefinementCtx) {
  validateReviewRating(data.rating, ctx);
  refineReviewProgress(data, ctx);
}

// Any stored review: a grade, or an ignored row with no rating. Twin of Rust `InsertReviewData::validate_row`.
export const reviewRowSchema = reviewFieldsSchema.superRefine((data, ctx) => {
  if (!(data.rating === RATING_NONE && data.isIgnored)) validateReviewRating(data.rating, ctx);
  refineReviewProgress(data, ctx);
});

export type Review = z.infer<typeof reviewRowSchema>;

export type GetReviewsData = { cardId: Card["id"] };

export const cardReviewTotalsSchema = z.object({
  cardId: cardValidation.shape.id,
  count: z.coerce.number(),
  time: z.coerce.number(),
});

export type CardReviewTotals = z.infer<typeof cardReviewTotalsSchema>;

// INVARIANT: mirrors Rust `InsertReviewData` (crates/koloda/src/domain/reviews.rs) — no
// `createdAt` field; the repo stamps it at insert time (`submitLessonResult` / `insert_review`).
export const insertReviewSchema = reviewFieldsSchema.omit({ id: true, createdAt: true }).superRefine(refineReview);

export type InsertReviewData = z.infer<typeof insertReviewSchema>;

/** The start of the learning day `days` after the one that holds `now`. */
export function getLearningDayStart(now: Date, dayStartsAt: string, days: number) {
  const { hours, minutes } = parseDayStartsAt(dayStartsAt);

  // INVARIANT: must match Rust `learning_day_range_at`. Each boundary resolves `dayStartsAt` on its own calendar date,
  // so a boundary that a DST gap moves on one date does not move its neighbors, and windows never overlap.
  const boundaryAt = (dayOffset: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, hours, minutes, 0, 0);

  return boundaryAt(now < boundaryAt(0) ? days - 1 : days);
}

export function getLearningDayRangeAt(now: Date, dayStartsAt: string) {
  return {
    from: getLearningDayStart(now, dayStartsAt, 0).toISOString(),
    to: getLearningDayStart(now, dayStartsAt, 1).toISOString(),
  };
}

export function getCurrentLearningDayRange(dayStartsAt: string) {
  return getLearningDayRangeAt(new Date(), dayStartsAt);
}

export type GetReviewTotalsProps = {
  from: Date | string | number;
  to: Date | string | number;
};

type ReviewTotals = Record<LessonType, number>;

export const reviewTotalsSchema = z.object({
  untouched: z.coerce.number(),
  learn: z.coerce.number(),
  review: z.coerce.number(),
  total: z.coerce.number(),
}) satisfies z.ZodType<ReviewTotals>;

export function calculateTodaysReviewTotals({ dailyLimits }: ResolvedLearningSettings, reviewTotals: ReviewTotals) {
  const countedTotal = LEARNING_DAILY_LIMIT_TYPES.reduce(
    (total, type) => (dailyLimits[type].counts ? total + Number(reviewTotals[type] || 0) : total),
    0,
  );
  const normalizedReviewTotals = { ...reviewTotals, total: countedTotal };
  const { untouched, learn, review, total } = normalizedReviewTotals;
  const meta = {
    isUntouchedOverTheLimit: isBucketOverDailyLimit(
      dailyLimits.untouched.counts,
      untouched,
      dailyLimits.untouched.value,
      total,
      dailyLimits.total,
    ),
    isLearnOverTheLimit: isBucketOverDailyLimit(
      dailyLimits.learn.counts,
      learn,
      dailyLimits.learn.value,
      total,
      dailyLimits.total,
    ),
    isReviewOverTheLimit: isBucketOverDailyLimit(
      dailyLimits.review.counts,
      review,
      dailyLimits.review.value,
      total,
      dailyLimits.total,
    ),
    isTotalOverTheLimit: isFiniteDailyLimitOver(dailyLimits.total, total, "total"),
  };
  return { dailyLimits, reviewTotals: normalizedReviewTotals, meta };
}

export type TodaysReviewTotals = ReturnType<typeof calculateTodaysReviewTotals>;

// Twin of `createUpdateCardProgress`: the submit payload must carry exactly the fields
// Rust `InsertReviewData` deserializes — other ts-fsrs revlog keys (cardId, scheduleStatus) must not leak.
export function createReviewFromReviewFSRS(input: FSRSRevlog): Omit<InsertReviewData, "cardId" | "time" | "isIgnored"> {
  const {
    rating,
    state,
    dueAt,
    lastReviewAt,
    reviewTime,
    stability,
    stabilityFast,
    difficulty,
    scheduledDays,
    learningStep,
  } = input;
  return {
    rating,
    state,
    dueAt,
    lastReviewedAt: lastReviewAt,
    reviewedAt: reviewTime,
    stability,
    stabilityFast,
    difficulty,
    scheduledDays,
    learningSteps: learningStep,
  };
}
