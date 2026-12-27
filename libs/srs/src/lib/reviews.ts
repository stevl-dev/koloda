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

function refineReview(data: ReviewRefinementValues, ctx: z.RefinementCtx) {
  validateReviewRating(data.rating, ctx);
  validateProgressFields(data, REVIEWS_PROGRESS_FIELD_CODES, ctx);
  validateReviewTime(data.time, ctx);
}

export const reviewRowSchema = reviewFieldsSchema.superRefine(refineReview);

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

export function getLearningDayRangeAt(now: Date, dayStartsAt: string) {
  const { hours, minutes } = parseDayStartsAt(dayStartsAt);

  // INVARIANT: must match Rust `learning_day_range_at`. Each boundary resolves `dayStartsAt` on its own calendar date,
  // so a boundary that a DST gap moves on one date does not move its neighbors, and windows never overlap.
  const boundaryAt = (dayOffset: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, hours, minutes, 0, 0);

  const todayBoundary = boundaryAt(0);
  const [from, to] = now < todayBoundary ? [boundaryAt(-1), todayBoundary] : [todayBoundary, boundaryAt(1)];

  return {
    from: from.toISOString(),
    to: to.toISOString(),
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
