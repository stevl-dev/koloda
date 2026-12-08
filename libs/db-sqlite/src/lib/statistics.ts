import { AppError, learningSettingsValidation, throwKnownError } from "@koloda/app";
import {
  countOverdue,
  FORECAST_DAYS,
  forecastByLearningDay,
  groupAddedByLearningDay,
  groupReviewsByHour,
  groupReviewsByLearningDay,
  learningDayDate,
  MATURE_INTERVAL_DAYS,
} from "@koloda/srs";
import type { GetStatisticsData, Statistics } from "@koloda/srs";
import { getAlgorithm } from "./algorithms";
import type { DB } from "./db";
import { getDeck } from "./decks";
import { getSettings } from "./settings";
import { FSRS_LEARNING, FSRS_NEW, FSRS_RELEARNING, FSRS_REVIEW } from "./sql";

// Statistics SQL — mirrors Rust `repo/statistics.rs`. Grouping into learning days lives in `@koloda/srs`.

const DAY_MS = 86_400_000;

export async function getStatistics(db: DB, { deckId }: GetStatisticsData): Promise<Statistics> {
  return throwKnownError("db.get", async () => {
    const learningSettings = await getSettings(db, "learning");
    // WHY: absent learning settings fail with `db.get` like desktop `get_statistics`.
    if (!learningSettings) throw new AppError("db.get");
    const { dayStartsAt } = learningSettingsValidation.parse(learningSettings.content);
    const deck = deckId ?? null;
    const now = new Date();

    const reviews = await db.all(
      `SELECT r.created_at AS createdAt, r.state AS state, r.rating AS rating, r.time AS time
       FROM reviews r
       JOIN cards c ON c.id = r.card_id
       WHERE r.is_ignored = 0
         AND (?1 IS NULL OR c.deck_id = ?1)
       ORDER BY r.created_at, r.id`,
      [deck],
    );

    const cards = await db.get(
      `SELECT
         COUNT(*) FILTER (WHERE state = ${FSRS_NEW}) AS new,
         COUNT(*) FILTER (WHERE state = ${FSRS_LEARNING}) AS learning,
         COUNT(*) FILTER (WHERE state = ${FSRS_RELEARNING}) AS relearning,
         COUNT(*) FILTER (WHERE state = ${FSRS_REVIEW}) AS review,
         COUNT(*) FILTER (WHERE state = ${FSRS_REVIEW} AND scheduled_days < ?2) AS young,
         COUNT(*) FILTER (WHERE state = ${FSRS_REVIEW} AND scheduled_days >= ?2) AS mature
       FROM cards
       WHERE (?1 IS NULL OR deck_id = ?1)`,
      [deck, MATURE_INTERVAL_DAYS],
    );

    // WHY: a bound past the last forecast day keeps the read small; the domain drops what falls after it.
    const dueBefore = now.getTime() + (FORECAST_DAYS + 2) * DAY_MS;
    const dueRows = await db.all(
      `SELECT due_at AS dueAt
       FROM cards
       WHERE NOT (state = ${FSRS_NEW})
         AND due_at IS NOT NULL
         AND due_at < ?2
         AND (?1 IS NULL OR deck_id = ?1)`,
      [deck, dueBefore],
    );
    const dueAts = dueRows.map((row) => Number(row.dueAt));

    const createdRows = await db.all(
      `SELECT created_at AS createdAt
       FROM cards
       WHERE (?1 IS NULL OR deck_id = ?1)
       ORDER BY created_at`,
      [deck],
    );

    const reviewCardRows = await db.all(
      `SELECT c.scheduled_days AS scheduledDays, c.stability AS stability, c.stability_fast AS stabilityFast,
              c.difficulty AS difficulty, c.last_reviewed_at AS lastReviewedAt, d.algorithm_id AS algorithmId
       FROM cards c
       JOIN decks d ON d.id = c.deck_id
       WHERE c.state = ${FSRS_REVIEW}
         AND (?1 IS NULL OR c.deck_id = ?1)
       ORDER BY c.id`,
      [deck],
    );
    const reviewCards = reviewCardRows.map((row) => ({
      scheduledDays: Number(row.scheduledDays),
      stability: Number(row.stability),
      stabilityFast: Number(row.stabilityFast),
      difficulty: Number(row.difficulty),
      lastReviewedAt: row.lastReviewedAt === null ? null : new Date(Number(row.lastReviewedAt)),
      algorithmId: String(row.algorithmId),
    }));
    const algorithms = [];
    for (const id of [...new Set(reviewCards.map(({ algorithmId }) => algorithmId))].sort()) {
      const reviewAlgorithm = await getAlgorithm(db, id);
      if (reviewAlgorithm) algorithms.push({ id, weights: reviewAlgorithm.content.weights });
    }

    const statisticsReviews = reviews.map((row) => ({
      createdAt: Number(row.createdAt),
      state: Number(row.state),
      rating: Number(row.rating),
      time: Number(row.time),
    }));

    const algorithmId = deckId ? (await getDeck(db, deckId))?.algorithmId : undefined;
    const algorithm = algorithmId ? await getAlgorithm(db, algorithmId) : null;

    return {
      today: learningDayDate(now, dayStartsAt),
      days: groupReviewsByLearningDay(statisticsReviews, dayStartsAt),
      hours: groupReviewsByHour(statisticsReviews, dayStartsAt),
      added: groupAddedByLearningDay(
        createdRows.map((row) => Number(row.createdAt)),
        dayStartsAt,
      ),
      cards: {
        new: Number(cards?.new ?? 0),
        learning: Number(cards?.learning ?? 0),
        relearning: Number(cards?.relearning ?? 0),
        review: Number(cards?.review ?? 0),
        young: Number(cards?.young ?? 0),
        mature: Number(cards?.mature ?? 0),
      },
      forecast: forecastByLearningDay(dueAts, now, dayStartsAt),
      desiredRetention: algorithm?.content.retention ?? null,
      overdue: countOverdue(dueAts, now, dayStartsAt),
      reviewCards,
      algorithms,
    };
  });
}
