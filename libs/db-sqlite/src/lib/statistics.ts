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
import { getDeck, subtreeIds } from "./decks";
import { getSettings } from "./settings";
import { FSRS_LEARNING, FSRS_NEW, FSRS_RELEARNING, FSRS_REVIEW } from "./sql";

// Statistics SQL — mirrors Rust `repo/statistics.rs`. Grouping into learning days lives in `@koloda/srs`.

const DAY_MS = 86_400_000;

export async function getStatistics(db: DB, { deckId, withSubdecks }: GetStatisticsData): Promise<Statistics> {
  return throwKnownError("db.get", async () => {
    const learningSettings = await getSettings(db, "learning");
    // WHY: absent learning settings fail with `db.get` like desktop `get_statistics`.
    if (!learningSettings) throw new AppError("db.get");
    const { dayStartsAt } = learningSettingsValidation.parse(learningSettings.content);
    // WHY: one JSON array of the decks in scope, or null for all decks, keeps each query's filter one parameter.
    const scope = deckId ? (withSubdecks ? await subtreeIds(db, deckId) : [deckId]) : null;
    const deck = scope ? JSON.stringify(scope) : null;
    const now = new Date();

    const reviews = await db.all(
      `SELECT r.created_at AS createdAt, r.state AS state, r.rating AS rating, r.time AS time
       FROM reviews r
       JOIN cards c ON c.id = r.card_id
       WHERE r.is_ignored = 0
         AND (?1 IS NULL OR c.deck_id IN (SELECT value FROM json_each(?1)))
       ORDER BY r.created_at, r.id`,
      [deck],
    );

    const cards = await db.get(
      `SELECT
         COUNT(*) FILTER (WHERE state = ${FSRS_NEW} AND is_suspended = 0) AS new,
         COUNT(*) FILTER (WHERE state = ${FSRS_LEARNING} AND is_suspended = 0) AS learning,
         COUNT(*) FILTER (WHERE state = ${FSRS_RELEARNING} AND is_suspended = 0) AS relearning,
         COUNT(*) FILTER (WHERE state = ${FSRS_REVIEW} AND is_suspended = 0) AS review,
         COUNT(*) FILTER (WHERE state = ${FSRS_REVIEW} AND is_suspended = 0 AND scheduled_days < ?2) AS young,
         COUNT(*) FILTER (WHERE state = ${FSRS_REVIEW} AND is_suspended = 0 AND scheduled_days >= ?2) AS mature,
         COUNT(*) FILTER (WHERE is_suspended = 1) AS suspended
       FROM cards
       WHERE (?1 IS NULL OR deck_id IN (SELECT value FROM json_each(?1)))`,
      [deck, MATURE_INTERVAL_DAYS],
    );

    // WHY: a bound past the last forecast day keeps the read small; the domain drops what falls after it.
    const dueBefore = now.getTime() + (FORECAST_DAYS + 2) * DAY_MS;
    const dueRows = await db.all(
      `SELECT due_at AS dueAt
       FROM cards
       WHERE NOT (state = ${FSRS_NEW})
         AND is_suspended = 0
         AND due_at IS NOT NULL
         AND due_at < ?2
         AND (?1 IS NULL OR deck_id IN (SELECT value FROM json_each(?1)))`,
      [deck, dueBefore],
    );
    const dueAts = dueRows.map((row) => Number(row.dueAt));

    const createdRows = await db.all(
      `SELECT created_at AS createdAt
       FROM cards
       WHERE (?1 IS NULL OR deck_id IN (SELECT value FROM json_each(?1)))
       ORDER BY created_at`,
      [deck],
    );

    const reviewCardRows = await db.all(
      `SELECT c.scheduled_days AS scheduledDays, c.stability AS stability, c.stability_fast AS stabilityFast,
              c.difficulty AS difficulty, c.last_reviewed_at AS lastReviewedAt, d.algorithm_id AS algorithmId
       FROM cards c
       JOIN decks d ON d.id = c.deck_id
       WHERE c.state = ${FSRS_REVIEW}
         AND c.is_suspended = 0
         AND (?1 IS NULL OR c.deck_id IN (SELECT value FROM json_each(?1)))
       ORDER BY c.entry_id, c.created_at, c.id`,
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

    // WHY: one figure is meaningful only when every deck in scope aims for it; All decks never shows one.
    const scopeAlgorithmIds = new Set<string>();
    for (const id of scope ?? []) {
      const scopeDeck = await getDeck(db, id);
      if (scopeDeck) scopeAlgorithmIds.add(scopeDeck.algorithmId);
    }
    const [algorithmId] = scopeAlgorithmIds;
    const algorithm = scopeAlgorithmIds.size === 1 && algorithmId ? await getAlgorithm(db, algorithmId) : null;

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
        suspended: Number(cards?.suspended ?? 0),
      },
      forecast: forecastByLearningDay(dueAts, now, dayStartsAt),
      desiredRetention: algorithm?.content.retention ?? null,
      overdue: countOverdue(dueAts, now, dayStartsAt),
      reviewCards,
      algorithms,
    };
  });
}
