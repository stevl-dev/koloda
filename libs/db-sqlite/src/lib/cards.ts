import { AppError, throwKnownError } from "@koloda/app";
import { cardRowSchema, RATING_NONE } from "@koloda/srs";
import type {
  Card,
  GetCardsParams,
  ResetCardProgressData,
  ResetCardsProgressData,
  SetCardsDueDateData,
  SetCardsSuspendedData,
} from "@koloda/srs";
import { CARD_SELECT, CARDS_WITH_ENTRIES } from "./columns";
import { deckScopeSql } from "./decks";
import type { DB } from "./db";
import { parseRow, parseRowOrUndefined, parseRows } from "./parse-rows";
import { insertReview } from "./reviews";
import { FSRS_NEW, FSRS_REVIEW, idSlices, placeholders } from "./sql";

// Card SQL. A card is an entry studied through one layout; its reads join the entry's deck, template, and content.
// Entries add, edit, and delete cards (`entries.ts`); this module reads them, resets their progress, sets their
// due dates, and suspends them.

/**
 * The cards of deck `deckId`, and with `withSubdecks` those of every deck below it, oldest entry first and each
 * entry's cards in the order they were made.
 */
export async function getCards(db: DB, { deckId, withSubdecks }: GetCardsParams) {
  return throwKnownError("db.get", async () => {
    const sql = deckScopeSql("c.deck_id", withSubdecks);
    const result = await db.all(
      `${sql.with} SELECT ${CARD_SELECT} FROM ${CARDS_WITH_ENTRIES} WHERE ${sql.scope}
       ORDER BY e.created_at, e.id, c.created_at, c.id`,
      [deckId],
    );
    return parseRows(cardRowSchema, result);
  });
}

/** Each deck's cards and entries; a deck with no cards is absent. Twin of Rust `get_card_counts`. */
export async function getCardCounts(db: DB): Promise<Record<string, { cards: number; entries: number }>> {
  return throwKnownError("db.get", async () => {
    const rows = await db.all(
      `SELECT deck_id AS deckId, COUNT(*) AS count, COUNT(DISTINCT entry_id) AS entryCount FROM cards GROUP BY deck_id`,
    );

    const counts: Record<string, { cards: number; entries: number }> = {};
    for (const row of rows) counts[String(row.deckId)] = { cards: Number(row.count), entries: Number(row.entryCount) };
    return counts;
  });
}

async function getCard(db: DB, id: Card["id"]) {
  return throwKnownError("db.get", async () => {
    const result = await db.get(`SELECT ${CARD_SELECT} FROM ${CARDS_WITH_ENTRIES} WHERE c.id = ? LIMIT 1`, [id]);
    return parseRowOrUndefined(cardRowSchema, result);
  });
}

const RESET_PROGRESS = `SET state = ?, due_at = NULL, stability = 0, stability_fast = 0, difficulty = 0,
    scheduled_days = 0, learning_steps = 0, reps = 0, lapses = 0, last_reviewed_at = NULL`;

export async function resetCardProgress(db: DB, { id }: ResetCardProgressData) {
  return throwKnownError("db.update", async () => {
    const card = await getCard(db, id);
    if (!card) throw new AppError("not-found.cards.reset.card", `Card id: ${id}`);

    return db.transaction(async (tx) => {
      await tx.run(`DELETE FROM reviews WHERE card_id = ?`, [id]);
      await tx.run(`UPDATE cards ${RESET_PROGRESS} WHERE id = ?`, [FSRS_NEW, id]);

      const result = await tx.get(`SELECT ${CARD_SELECT} FROM ${CARDS_WITH_ENTRIES} WHERE c.id = ? LIMIT 1`, [id]);
      return parseRow(cardRowSchema, result);
    });
  });
}

export async function resetCardsProgress(db: DB, { ids }: ResetCardsProgressData) {
  if (ids.length === 0) return;
  return throwKnownError("db.update", async () => {
    await db.transaction(async (tx) => {
      // INVARIANT: a missing or New card is skipped, not an error, so a selection gone stale still resets the rest
      // (CARDS.md, Resetting Progress).
      for (const slice of idSlices(ids)) {
        const rows = await tx.all(`SELECT id FROM cards WHERE id IN (${placeholders(slice.length)}) AND state != ?`, [
          ...slice,
          FSRS_NEW,
        ]);
        const graded = rows.map((row) => String(row.id));
        if (graded.length === 0) continue;

        await tx.run(`DELETE FROM reviews WHERE card_id IN (${placeholders(graded.length)})`, graded);
        await tx.run(`UPDATE cards ${RESET_PROGRESS} WHERE id IN (${placeholders(graded.length)})`, [
          FSRS_NEW,
          ...graded,
        ]);
      }
    });
  });
}

const DAY_MS = 86_400_000;

export async function setCardsDueDate(db: DB, { cards }: SetCardsDueDateData) {
  return throwKnownError("db.update", async () => {
    await db.transaction(async (tx) => {
      const now = new Date();
      const seen = new Set<Card["id"]>();
      for (const { id, dueAt } of cards) {
        if (seen.has(id)) continue;
        seen.add(id);
        const card = await getCard(tx, id);
        // INVARIANT: a missing or New card is skipped, not an error (CARDS.md, Setting a Due Date).
        if (!card || card.state === FSRS_NEW) continue;

        const scheduledDays = Math.max(0, dueAt.getTime() - (card.lastReviewedAt ?? now).getTime()) / DAY_MS;
        // INVARIANT: `last_reviewed_at` stays: the next grade counts the time since the last real review.
        await tx.run(`UPDATE cards SET state = ?, due_at = ?, scheduled_days = ?, learning_steps = 0 WHERE id = ?`, [
          FSRS_REVIEW,
          dueAt,
          scheduledDays,
          id,
        ]);
        await insertReview(tx, {
          cardId: id,
          rating: RATING_NONE,
          state: card.state,
          dueAt,
          lastReviewedAt: card.lastReviewedAt,
          reviewedAt: now,
          stability: card.stability,
          stabilityFast: card.stabilityFast,
          difficulty: card.difficulty,
          scheduledDays,
          learningSteps: card.learningSteps,
          time: 0,
          isIgnored: true,
        });
      }
    });
  });
}

export async function setCardsSuspended(db: DB, { ids, isSuspended }: SetCardsSuspendedData) {
  return throwKnownError("db.update", async () => {
    await db.transaction(async (tx) => {
      // INVARIANT: a missing card is skipped, not an error (CARDS.md, Suspending Cards).
      for (const slice of idSlices(ids)) {
        await tx.run(`UPDATE cards SET is_suspended = ? WHERE id IN (${placeholders(slice.length)})`, [
          isSuspended,
          ...slice,
        ]);
      }
    });
  });
}
