import { AppError, mintedUuidv7, throwKnownError } from "@koloda/app";
import { learningSettingsValidation } from "@koloda/app";
import {
  calculateTodaysReviewTotals,
  cardReviewTotalsSchema,
  getCurrentLearningDayRange,
  reviewRowSchema,
  reviewTotalsSchema,
} from "@koloda/srs";
import type { GetCardsParams, GetReviewsData, GetReviewTotalsProps, InsertReviewData } from "@koloda/srs";
import { REVIEW_SELECT } from "./columns";
import type { DB } from "./db";
import { deckScopeSql } from "./decks";
import { parseRow, parseRows } from "./parse-rows";
import { getSettings } from "./settings";
import { FSRS_LEARNING, FSRS_NEW, FSRS_RELEARNING, FSRS_REVIEW, nowMs, toUnixMs } from "./sql";

export async function getReviews(db: DB, { cardId }: GetReviewsData) {
  return throwKnownError("db.get", async () => {
    const result = await db.all(`SELECT ${REVIEW_SELECT} FROM reviews WHERE card_id = ? ORDER BY created_at, id`, [
      cardId,
    ]);
    return parseRows(reviewRowSchema, result);
  });
}

// INVARIANT: the one review write; callers validate `data` and wrap it in their own transaction.
export async function insertReview(tx: DB, data: InsertReviewData) {
  await tx.run(
    `INSERT INTO reviews (id, card_id, rating, state, due_at, last_reviewed_at, reviewed_at, stability,
                          stability_fast, difficulty, scheduled_days, learning_steps, time, is_ignored, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      mintedUuidv7(),
      data.cardId,
      data.rating,
      data.state,
      data.dueAt,
      data.lastReviewedAt,
      data.reviewedAt,
      data.stability,
      data.stabilityFast,
      data.difficulty,
      data.scheduledDays,
      data.learningSteps,
      data.time,
      data.isIgnored,
      nowMs(),
    ],
  );
}

/** Review totals of each card of deck `deckId`, and with `withSubdecks` of every deck below it. */
export async function getCardReviewTotals(db: DB, { deckId, withSubdecks }: GetCardsParams) {
  return throwKnownError("db.get", async () => {
    const sql = deckScopeSql("c.deck_id", withSubdecks);
    const result = await db.all(
      `${sql.with}
       SELECT r.card_id AS cardId, COUNT(*) AS count, SUM(r.time) AS time
       FROM reviews r
       JOIN cards c ON c.id = r.card_id
       WHERE ${sql.scope}
         AND r.is_ignored = 0
       GROUP BY r.card_id
       ORDER BY c.entry_id, c.created_at, c.id`,
      [deckId],
    );
    return parseRows(cardReviewTotalsSchema, result);
  });
}

async function getReviewTotals(db: DB, { from, to }: GetReviewTotalsProps) {
  return throwKnownError("db.get", async () => {
    // WHY: Today's totals are a created_at log for the learning-day window, not cards due now.
    // due_at on a review row is the card's due date before that grade, not a review time.
    // Do not add due_at to these FILTERs — that miscounts Learn/Review vs desktop (`get_review_totals`).
    const result = await db.get(
      `SELECT
         COUNT(*) FILTER (WHERE state = ${FSRS_NEW}) AS untouched,
         COUNT(*) FILTER (WHERE state IN (${FSRS_LEARNING}, ${FSRS_RELEARNING})) AS learn,
         COUNT(*) FILTER (WHERE state = ${FSRS_REVIEW}) AS review,
         COUNT(*) FILTER (WHERE state IN (${FSRS_NEW}, ${FSRS_LEARNING}, ${FSRS_REVIEW}, ${FSRS_RELEARNING})) AS total
       FROM reviews
       WHERE is_ignored = 0
         AND created_at >= ?
         AND created_at < ?`,
      [toUnixMs(from), toUnixMs(to)],
    );

    return parseRow(reviewTotalsSchema, result ?? {});
  });
}

export async function getTodaysReviewTotals(db: DB) {
  return throwKnownError("db.get", async () => {
    const learningSettings = await getSettings(db, "learning");
    // WHY: absent learning settings fail with `db.get` like desktop `get_todays_review_totals`;
    // parsing `undefined` would leak a ZodError instead of an AppError.
    if (!learningSettings) throw new AppError("db.get");
    const content = learningSettingsValidation.parse(learningSettings.content);
    const { from, to } = getCurrentLearningDayRange(content.dayStartsAt);
    const reviewTotals = await getReviewTotals(db, { from, to });

    return calculateTodaysReviewTotals(content, reviewTotals);
  });
}
