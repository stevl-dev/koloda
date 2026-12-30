import {
  AppError,
  DEFAULT_DAY_STARTS_AT,
  learningSettingsValidation,
  mintedUuidv7,
  throwKnownError,
} from "@koloda/app";
import type {
  Deck,
  LessonAmounts,
  LessonData,
  LessonFilters,
  LessonResultData,
  LessonsResult,
  Template,
} from "@koloda/srs";
import {
  cardRowSchema,
  convertTemplateToLessonTemplate,
  getLearningDayRangeAt,
  isTagMatch,
  lessonAlgorithmRowSchema,
  lessonDeckSchema,
  lessonTemplateRowSchema,
  libraryTags,
  parseLessonResult,
  validateLessonAmounts,
} from "@koloda/srs";
import { CARD_SELECT, CARDS_WITH_ENTRIES } from "./columns";
import type { DB } from "./db";
import { DECK_CLOSURE_CTE, DECK_TREE_CTES, getDecks, sortByTitle } from "./decks";
import { parseRows } from "./parse-rows";
import { getSettings } from "./settings";
import { FSRS_LEARNING, FSRS_NEW, FSRS_RELEARNING, FSRS_REVIEW, nowMs, placeholders } from "./sql";

function lessonDeckFilter(column: string, deckIds: Deck["id"][] | undefined, prefix: "WHERE" | "AND") {
  if (!deckIds?.length) return { sql: "", params: [] as unknown[] };
  return { sql: ` ${prefix} ${column} IN (${placeholders(deckIds.length)})`, params: [...deckIds] };
}

/** Like `lessonDeckFilter`, but `column` matches the listed decks and every deck below them; needs `deck_closure`. */
function subtreeFilter(column: string, deckIds: Deck["id"][] | undefined, prefix: "WHERE" | "AND") {
  const filter = lessonDeckFilter("k.ancestor", deckIds, "WHERE");
  if (!filter.params.length) return filter;
  return { sql: ` ${prefix} ${column} IN (SELECT k.id FROM deck_closure k${filter.sql})`, params: filter.params };
}

const LESSON_CTES = `WITH RECURSIVE ${DECK_TREE_CTES}, ${DECK_CLOSURE_CTE}`;

/**
 * The stored spellings that match the lesson's tag, as a JSON array; none without a tag. Twin of Rust
 * `tag_spellings_json`.
 */
// WHY: the match ignores case by Unicode (`isTagMatch`), and SQLite's `lower` folds ASCII only, so it runs here over the
// stored spellings, and SQL compares them exactly.
async function getTagSpellingsJson(db: DB, tag: string | undefined) {
  if (!tag) return undefined;
  const rows = await db.all(`SELECT DISTINCT t.value FROM entries e JOIN json_each(e.tags) t`);
  return JSON.stringify(rows.map((row) => String(row["value"])).filter((spelling) => isTagMatch(spelling, tag)));
}

/**
 * The lesson's tag filter: `cte` defines `tagged_entries(id)` after a comma, and `condition` keeps a card `c` of one of
 * them after an ` AND `. Both are empty without a tag. `param` is the placeholder the spellings bind to.
 */
function tagFilter(spellings: string | undefined, param: string) {
  if (spellings === undefined) return { cte: "", condition: "", params: [] as unknown[] };
  return {
    cte: `, tagged_entries(id) AS (
      SELECT DISTINCT e.id FROM entries e JOIN json_each(e.tags) t
      WHERE t.value IN (SELECT value FROM json_each(${param}))
    )`,
    condition: " AND c.entry_id IN (SELECT id FROM tagged_entries)",
    params: [spellings] as unknown[],
  };
}

/** The start of the learning day that `at` falls in, by the learning settings' `dayStartsAt`. Twin of Rust's. */
async function getLearningDayStart(db: DB, at: Date) {
  const settings = await getSettings(db, "learning");
  // WHY: lessons work before the learning settings are first saved, on the default day start.
  const dayStartsAt = settings ? learningSettingsValidation.parse(settings.content).dayStartsAt : DEFAULT_DAY_STARTS_AT;
  return Date.parse(getLearningDayRangeAt(at, dayStartsAt).from);
}

/**
 * `lesson_new_cards(id)`: the untouched cards a lesson may take, one per entry, the entry's first by creation; none
 * from an entry with a card reviewed since `dayStart`, the learning day's start placeholder (LESSONS.md §New Cards of
 * an Entry). Twin of Rust `lesson_new_cards_cte`.
 */
function lessonNewCardsCte(dayStart: string) {
  return `
  lesson_new_cards(id) AS (
    SELECT id FROM (
      SELECT c.id, ROW_NUMBER() OVER (PARTITION BY c.entry_id ORDER BY c.created_at, c.id) AS position
      FROM cards c
      WHERE c.state = ${FSRS_NEW}
        AND c.entry_id NOT IN (
          SELECT s.entry_id FROM reviews r JOIN cards s ON s.id = r.card_id
          WHERE r.created_at >= ${dayStart}
        )
    )
    WHERE position = 1
  )`;
}

// WHY: each deck's own cards, not its subdecks', by lesson type; the parameters are the due cutoff and the learning
// day's start. `tagCondition` is `tagFilter`'s `condition`.
const ownAmountsCte = (tagCondition: string) => `${lessonNewCardsCte("?2")},
  own_amounts(id, untouched, learn, review) AS (
    SELECT d.id,
           COALESCE(SUM(CASE WHEN c.id IN (SELECT id FROM lesson_new_cards) THEN 1 END), 0),
           COALESCE(SUM(CASE WHEN c.state IN (${FSRS_LEARNING}, ${FSRS_RELEARNING}) AND c.due_at < ?1 THEN 1 END), 0),
           COALESCE(SUM(CASE WHEN c.state = ${FSRS_REVIEW} AND c.due_at < ?1 THEN 1 END), 0)
    FROM decks d
    LEFT JOIN cards c ON c.deck_id = d.id${tagCondition}
    GROUP BY d.id
  )
`;

export async function getLessons(db: DB, dueAt: Date, filters: LessonFilters = {}): Promise<LessonsResult> {
  return throwKnownError("db.get", async () => {
    // WHY: a deck's row sums its whole subtree, so the total counts cards, not rows: a card in a subdeck is in its
    // parent's row too.
    const deckFilter = lessonDeckFilter("d.id", filters.deckIds, "WHERE");
    const dayStart = await getLearningDayStart(db, dueAt);
    const spellings = await getTagSpellingsJson(db, filters.tag);
    // WHY: the deck filter's bare placeholders number on from the largest one before them, so the tag's is `?3`.
    const tagged = tagFilter(spellings, "?3");
    const result = await db.all(
      `${LESSON_CTES}${tagged.cte}, ${ownAmountsCte(tagged.condition)}
      SELECT d.id, d.title, t.parent_id AS parentId,
             SUM(o.untouched) AS untouched, SUM(o.learn) AS learn, SUM(o.review) AS review,
             SUM(o.untouched + o.learn + o.review) AS total
      FROM decks d
      JOIN deck_tree t ON t.id = d.id
      JOIN deck_closure k ON k.ancestor = d.id
      JOIN own_amounts o ON o.id = k.id
      ${deckFilter.sql}
      GROUP BY d.id, d.title, t.parent_id`,
      [dueAt.getTime(), dayStart, ...tagged.params, ...deckFilter.params],
    );
    const lessonDecks = sortByTitle(parseRows(lessonDeckSchema, result));

    const totalFilter = subtreeFilter("o.id", filters.deckIds, "WHERE");
    const totals = await db.get(
      `${LESSON_CTES}${tagged.cte}, ${ownAmountsCte(tagged.condition)}
      SELECT SUM(o.untouched) AS untouched, SUM(o.learn) AS learn, SUM(o.review) AS review
      FROM own_amounts o${totalFilter.sql}`,
      [dueAt.getTime(), dayStart, ...tagged.params, ...totalFilter.params],
    );
    const untouched = Number(totals?.["untouched"] ?? 0);
    const learn = Number(totals?.["learn"] ?? 0);
    const review = Number(totals?.["review"] ?? 0);

    const cardFilter = subtreeFilter("c.deck_id", filters.deckIds, "AND");
    const nextDueTagged = tagFilter(spellings, "?2");
    const nextDue = await db.get(
      `${LESSON_CTES}${nextDueTagged.cte}
       SELECT MIN(c.due_at) AS next_due_at FROM cards c
       WHERE c.state IN (${FSRS_LEARNING}, ${FSRS_RELEARNING}, ${FSRS_REVIEW}) AND c.due_at >= ?1${cardFilter.sql}${nextDueTagged.condition}`,
      [dueAt.getTime(), ...nextDueTagged.params, ...cardFilter.params],
    );

    const scopeFilter = subtreeFilter("c.deck_id", filters.deckIds, "WHERE");
    const tagRows = await db.all(
      `${LESSON_CTES}
       SELECT t.value FROM cards c JOIN entries e ON e.id = c.entry_id JOIN json_each(e.tags) t
       ${scopeFilter.sql}
       ORDER BY e.id, t.key`,
      scopeFilter.params,
    );
    return {
      total: { untouched, learn, review, total: untouched + learn + review },
      decks: lessonDecks,
      tags: libraryTags(tagRows.map((row) => String(row["value"]))),
      nextDueAt: nextDue?.next_due_at == null ? null : new Date(Number(nextDue.next_due_at)),
    };
  });
}

export async function getLessonCards(db: DB, dueAt: Date, filters: LessonFilters, amounts: LessonAmounts) {
  return throwKnownError("db.get", async () => {
    // WHY: SQLite reads `LIMIT < 0` as "no limit", so a negative amount would load every matching card instead of
    // failing.
    validateLessonAmounts(amounts);

    const untouchedFilter = subtreeFilter("c.deck_id", filters.deckIds, "AND");
    const learnFilter = subtreeFilter("c.deck_id", filters.deckIds, "AND");
    const reviewFilter = subtreeFilter("c.deck_id", filters.deckIds, "AND");
    // WHY: every placeholder here is bare, so they bind in the order they appear; the tag's comes first.
    const tagged = tagFilter(await getTagSpellingsJson(db, filters.tag), "?");

    const params: unknown[] = [
      ...tagged.params,
      await getLearningDayStart(db, dueAt),
      ...untouchedFilter.params,
      amounts.untouched,
      dueAt.getTime(),
      ...learnFilter.params,
      amounts.learn,
      dueAt.getTime(),
      ...reviewFilter.params,
      amounts.review,
    ];

    // WHY: a template save makes its cards at one time, so the entry's age breaks the tie, as on the native hosts,
    // where a card's id is a hash.
    const rows = await db.all(
      `${LESSON_CTES}${tagged.cte}, ${lessonNewCardsCte("?")}
       SELECT * FROM (
         SELECT ${CARD_SELECT}
         FROM ${CARDS_WITH_ENTRIES}
         WHERE c.id IN (SELECT id FROM lesson_new_cards)${untouchedFilter.sql}${tagged.condition}
         ORDER BY c.created_at, e.created_at, e.id, c.id
         LIMIT ?
       )

       UNION ALL

       SELECT * FROM (
         SELECT ${CARD_SELECT}
         FROM ${CARDS_WITH_ENTRIES}
         WHERE c.state IN (${FSRS_LEARNING}, ${FSRS_RELEARNING}) AND c.due_at < ?${learnFilter.sql}${tagged.condition}
         ORDER BY c.due_at
         LIMIT ?
       )

       UNION ALL

       SELECT * FROM (
         SELECT ${CARD_SELECT}
         FROM ${CARDS_WITH_ENTRIES}
         WHERE c.state = ${FSRS_REVIEW} AND c.due_at < ?${reviewFilter.sql}${tagged.condition}
         ORDER BY c.due_at
         LIMIT ?
       )`,
      params,
    );

    return parseRows(cardRowSchema, rows);
  });
}

async function getLessonAlgorithms(db: DB, deckIds: Deck["id"][]) {
  return throwKnownError("db.get", async () => {
    if (!deckIds.length) return [];

    const result = await db.all(
      `SELECT DISTINCT a.id, a.content
       FROM algorithms a
       JOIN decks d ON d.algorithm_id = a.id
       WHERE d.id IN (${placeholders(deckIds.length)})`,
      deckIds,
    );

    return parseRows(lessonAlgorithmRowSchema, result);
  });
}

// INVARIANT: lesson templates are the cards' own, not their decks' current ones (CARDS.md §Relationships).
// A deck's template can change after its cards were added. Twin of Rust `get_lesson_templates`.
async function getLessonTemplates(db: DB, templateIds: Template["id"][]) {
  return throwKnownError("db.get", async () => {
    if (!templateIds.length) return [];

    const result = await db.all(
      `SELECT t.id, t.content
       FROM templates t
       WHERE t.id IN (${placeholders(templateIds.length)})`,
      templateIds,
    );
    const templates = parseRows(lessonTemplateRowSchema, result);

    return templates.map(convertTemplateToLessonTemplate);
  });
}

export async function getLessonData(
  db: DB,
  dueAt: Date,
  filters: LessonFilters,
  amounts: LessonAmounts,
): Promise<LessonData | null> {
  const lessonCards = await getLessonCards(db, dueAt, filters, amounts);
  // INVARIANT: empty match is `null`, not `{ cards: [], ... }`. Twin of Rust `get_lesson_data`
  // returning `None`. Spec: studying must not begin. `useLessonSession` maps a successful `null`
  // to the same finished path as an empty in-memory payload.
  if (lessonCards.length === 0) return null;

  const deckIdsSet = new Set<Deck["id"]>();
  const templateIdsSet = new Set<Template["id"]>();
  for (const { deckId, templateId } of lessonCards) {
    deckIdsSet.add(deckId);
    templateIdsSet.add(templateId);
  }
  const deckIds = Array.from(deckIdsSet);

  const lessonDecks = await getDecks(db, deckIds);
  const lessonTemplates = await getLessonTemplates(db, Array.from(templateIdsSet));
  const lessonAlgorithms = await getLessonAlgorithms(db, deckIds);

  return {
    cards: lessonCards,
    decks: lessonDecks,
    templates: lessonTemplates,
    algorithms: lessonAlgorithms,
  };
}

export async function submitLessonResult(db: DB, data: LessonResultData) {
  return throwKnownError("db.update", async () => {
    // WHY: a corrupted or buggy submit must fail here with desktop's codes, never poison the rows desktop would have
    // rejected. Parse before the transaction; persist what was parsed.
    const { card: progress, review: reviewData } = parseLessonResult(data);

    await db.transaction(async (tx) => {
      // WHY: a lesson grades a card as it was when the lesson loaded it. When the card was graded or reset since, this
      // result does not build on that, and saving it would undo it.
      const stored = await tx.get(`SELECT last_reviewed_at AS at FROM cards WHERE id = ?`, [progress.id]);
      if (stored && (stored.at ?? null) !== (reviewData.lastReviewedAt?.getTime() ?? null)) {
        throw new AppError("db.update", "the card was graded or reset since the lesson loaded it");
      }

      await tx.run(
        `UPDATE cards
         SET state = ?, due_at = ?, stability = ?, stability_fast = ?, difficulty = ?,
             scheduled_days = ?, learning_steps = ?, reps = ?, lapses = ?,
             last_reviewed_at = ?
         WHERE id = ?`,
        [
          progress.state,
          progress.dueAt,
          progress.stability,
          progress.stabilityFast,
          progress.difficulty,
          progress.scheduledDays,
          progress.learningSteps,
          progress.reps,
          progress.lapses,
          progress.lastReviewedAt ?? null,
          progress.id,
        ],
      );

      const reviewId = mintedUuidv7();
      await tx.run(
        `INSERT INTO reviews (id, card_id, rating, state, due_at, last_reviewed_at, reviewed_at, stability,
                              stability_fast, difficulty, scheduled_days, learning_steps, time, is_ignored, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          reviewId,
          reviewData.cardId,
          reviewData.rating,
          reviewData.state,
          reviewData.dueAt,
          reviewData.lastReviewedAt,
          reviewData.reviewedAt,
          reviewData.stability,
          reviewData.stabilityFast,
          reviewData.difficulty,
          reviewData.scheduledDays,
          reviewData.learningSteps,
          reviewData.time,
          reviewData.isIgnored,
          nowMs(),
        ],
      );
    });
  });
}
