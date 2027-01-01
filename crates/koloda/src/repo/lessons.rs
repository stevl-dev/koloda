//! Lesson SQL — mirrors `@koloda/db-sqlite` `lib/lessons.ts`.
//!
//! SQL, plus each write's sync capture of the field groups it changed. Validation lives in `domain/lessons`.

use chrono::{Local, TimeZone};
use koloda_sync_proto::payload::Payload;
use rusqlite::{OptionalExtension, Row};

use crate::app::db::{parse_json_column, Database};
use crate::app::error::{error_codes, throw_known_error, AppError};
use crate::app::utility::get_current_timestamp;
use crate::domain::algorithms_fsrs::AlgorithmFSRS;
use crate::domain::cards::Card;
use crate::domain::learning_day::learning_day_range_at;
use crate::domain::lessons::{
    GetLessonDataParams, GetLessonsParams, LessonAlgorithm, LessonAmounts, LessonData, LessonDeck, LessonResultData,
    LessonTemplate, LessonTemplateLayout, LessonTemplateLayoutItem, LessonsResult,
};
use crate::domain::settings::SettingsName;
use crate::domain::settings_learning::{LearningSettings, DEFAULT_DAY_STARTS_AT};
use crate::domain::tags::{is_tag_match, library_tags};
use crate::repo::cards::{get_card_row, scheduling_payload, select_card, CARDS_WITH_ENTRIES, CARD_COLUMNS};
use crate::repo::decks::{by_title, DECK_CLOSURE_CTE, DECK_TREE_CTES};
use crate::repo::fsrs_sql;
use crate::repo::reviews;
use crate::repo::settings as settings_repo;
use crate::repo::sync::capture::Capture;

fn get_lesson_deck_row(row: &Row) -> Result<LessonDeck, rusqlite::Error> {
    Ok(LessonDeck {
        id: row.get(0)?,
        title: row.get(1)?,
        parent_id: row.get(2)?,
        untouched: row.get::<_, Option<i64>>(3)?.unwrap_or(0),
        learn: row.get::<_, Option<i64>>(4)?.unwrap_or(0),
        review: row.get::<_, Option<i64>>(5)?.unwrap_or(0),
        total: row.get::<_, Option<i64>>(6)?.unwrap_or(0),
    })
}

pub fn get_lessons(db: &Database, params: GetLessonsParams) -> Result<LessonsResult, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        let day_start = rusqlite::types::Value::Integer(learning_day_start(db, params.due_at)?);
        db.with_conn(|conn| {
            let deck_ids = params
                .filters
                .as_ref()
                .and_then(|f| f.deck_ids.as_deref())
                .filter(|ids| !ids.is_empty());
            let tag = tag_spellings_json(conn, params.filters.as_ref().and_then(|f| f.tag.as_deref()))?;
            let due_at = rusqlite::types::Value::Integer(params.due_at);

            // WHY: a deck's row sums its whole subtree, so the total counts cards, not rows: a card in a subdeck is in
            // its parent's row too.
            let mut next_param = 3;
            let (filters, mut query_params) = lesson_deck_filter_sql("d.id", deck_ids, &mut next_param, "WHERE");
            let tagged = tag_filter_sql(tag.as_deref(), &mut next_param, &mut query_params);
            query_params.splice(0..0, [due_at.clone(), day_start.clone()]);
            let query = format!(
                r#"
            WITH RECURSIVE {DECK_TREE_CTES}, {DECK_CLOSURE_CTE}{tagged_cte}, {own}
            SELECT d.id, d.title, t.parent_id,
                   SUM(o.untouched), SUM(o.learn), SUM(o.review), SUM(o.untouched + o.learn + o.review)
            FROM decks d
            JOIN deck_tree t ON t.id = d.id
            JOIN deck_closure k ON k.ancestor = d.id
            JOIN own_amounts o ON o.id = k.id
            {filters}
            GROUP BY d.id, d.title, t.parent_id
            "#,
                tagged_cte = tagged.cte,
                own = own_amounts_cte("?1", "?2", &tagged.condition),
            );
            let mut decks = query_rows(conn, &query, &query_params, get_lesson_deck_row)?;
            decks.sort_by(|a, b| by_title((&a.title, &a.id), (&b.title, &b.id)));

            let mut next_param = 3;
            let (card_filters, mut total_params) = subtree_filter_sql("o.id", deck_ids, &mut next_param, "WHERE");
            let tagged = tag_filter_sql(tag.as_deref(), &mut next_param, &mut total_params);
            total_params.splice(0..0, [due_at.clone(), day_start]);
            let total_query = format!(
                "WITH RECURSIVE {DECK_TREE_CTES}, {DECK_CLOSURE_CTE}{tagged_cte}, {own}
                SELECT SUM(o.untouched), SUM(o.learn), SUM(o.review) FROM own_amounts o{card_filters}",
                tagged_cte = tagged.cte,
                own = own_amounts_cte("?1", "?2", &tagged.condition),
            );
            let total = query_row(conn, &total_query, &total_params, |row| {
                let untouched = row.get::<_, Option<i64>>(0)?.unwrap_or(0);
                let learn = row.get::<_, Option<i64>>(1)?.unwrap_or(0);
                let review = row.get::<_, Option<i64>>(2)?.unwrap_or(0);
                Ok(LessonAmounts {
                    untouched,
                    learn,
                    review,
                    total: untouched + learn + review,
                })
            })?;

            let mut next_param = 2;
            let (card_filters, mut next_due_params) = subtree_filter_sql("c.deck_id", deck_ids, &mut next_param, "AND");
            let tagged = tag_filter_sql(tag.as_deref(), &mut next_param, &mut next_due_params);
            next_due_params.insert(0, due_at);
            let next_due_query = format!(
                "WITH RECURSIVE {DECK_TREE_CTES}, {DECK_CLOSURE_CTE}{tagged_cte}
                SELECT MIN(c.due_at) FROM cards c
                WHERE c.is_suspended = 0 AND ({learn} OR {review}) AND c.due_at >= ?1{card_filters}{tag_condition}",
                tagged_cte = tagged.cte,
                tag_condition = tagged.condition,
                learn = fsrs_sql::in_learn("c.state"),
                review = fsrs_sql::eq_review("c.state"),
            );
            let next_due_at: Option<i64> = query_row(conn, &next_due_query, &next_due_params, |row| row.get(0))?;

            let mut next_param = 1;
            let (card_filters, scope_params) = subtree_filter_sql("c.deck_id", deck_ids, &mut next_param, "WHERE");
            let tags_query = format!(
                "WITH RECURSIVE {DECK_TREE_CTES}, {DECK_CLOSURE_CTE}
                SELECT t.value FROM cards c JOIN entries e ON e.id = c.entry_id JOIN json_each(e.tags) t
                {card_filters}
                ORDER BY e.id, t.key"
            );
            let tags = library_tags(query_rows(conn, &tags_query, &scope_params, |row| row.get(0))?);

            Ok(LessonsResult {
                total,
                decks,
                tags,
                next_due_at,
            })
        })
    })
}

/// The start of the learning day that `at` falls in, by the learning settings' `dayStartsAt`.
fn learning_day_start(db: &Database, at: i64) -> Result<i64, AppError> {
    // WHY: lessons work before the learning settings are first saved, on the default day start.
    let day_starts_at = match settings_repo::get_settings(db, SettingsName::Learning)? {
        Some(settings) => {
            serde_json::from_value::<LearningSettings>(settings.content)
                .map_err(|error| AppError::new(error_codes::UNKNOWN, Some(error.to_string())))?
                .day_starts_at
        }
        None => DEFAULT_DAY_STARTS_AT.to_owned(),
    };
    let at = Local
        .timestamp_millis_opt(at)
        .single()
        .ok_or_else(|| AppError::new(error_codes::UNKNOWN, Some(format!("no local time at {at}"))))?;
    Ok(learning_day_range_at(at, &day_starts_at)?.0)
}

/// `lesson_new_cards(id)`: the untouched cards a lesson may take, one per entry, the entry's first by creation;
/// none from an entry with a card reviewed since `day_start`, the learning day's start placeholder
/// (LESSONS.md §New Cards of an Entry). A suspended card is passed over, so the entry's next one takes its place.
fn lesson_new_cards_cte(day_start: &str) -> String {
    format!(
        "lesson_new_cards(id) AS (
            SELECT id FROM (
                SELECT c.id, ROW_NUMBER() OVER (PARTITION BY c.entry_id ORDER BY c.created_at, c.id) AS position
                FROM cards c
                WHERE {untouched} AND c.is_suspended = 0
                  AND c.entry_id NOT IN (
                      SELECT s.entry_id FROM reviews r JOIN cards s ON s.id = r.card_id
                      WHERE r.created_at >= {day_start} AND r.is_ignored = 0
                  )
            )
            WHERE position = 1
        )",
        untouched = fsrs_sql::eq_new("c.state"),
    )
}

/// `lesson_new_cards`, then `own_amounts(id, untouched, learn, review)`: each deck's own cards, not its subdecks', by
/// lesson type; `due_at` is the cutoff's placeholder and `day_start` the learning day's start's. `tag_condition` is
/// `TagFilter::condition`.
fn own_amounts_cte(due_at: &str, day_start: &str, tag_condition: &str) -> String {
    format!(
        "{new_cards},
        own_amounts(id, untouched, learn, review) AS (
            SELECT d.id,
                   COALESCE(SUM(CASE WHEN c.id IN (SELECT id FROM lesson_new_cards) THEN 1 END), 0),
                   COALESCE(SUM(CASE WHEN {learn} AND c.due_at < {due_at} THEN 1 END), 0),
                   COALESCE(SUM(CASE WHEN {review} AND c.due_at < {due_at} THEN 1 END), 0)
            FROM decks d
            LEFT JOIN cards c ON c.deck_id = d.id AND c.is_suspended = 0{tag_condition}
            GROUP BY d.id
        )",
        new_cards = lesson_new_cards_cte(day_start),
        learn = fsrs_sql::in_learn("c.state"),
        review = fsrs_sql::eq_review("c.state"),
    )
}

fn query_rows<T>(
    conn: &rusqlite::Connection,
    query: &str,
    params: &[rusqlite::types::Value],
    map: impl FnMut(&Row) -> Result<T, rusqlite::Error>,
) -> Result<Vec<T>, rusqlite::Error> {
    let mut stmt = conn.prepare(query)?;
    let rows = stmt.query_map(rusqlite::params_from_iter(params), map)?.collect();
    rows
}

fn query_row<T>(
    conn: &rusqlite::Connection,
    query: &str,
    params: &[rusqlite::types::Value],
    map: impl FnOnce(&Row) -> Result<T, rusqlite::Error>,
) -> Result<T, rusqlite::Error> {
    conn.query_row(query, rusqlite::params_from_iter(params), map)
}

pub fn get_lesson_cards(db: &Database, params: &GetLessonDataParams) -> Result<Vec<Card>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        params.validate()?;
        let day_start = learning_day_start(db, params.due_at)?;

        db.with_conn(|conn| {
            let deck_ids = params.filters.deck_ids.as_deref().filter(|ids| !ids.is_empty());
            let tag = tag_spellings_json(conn, params.filters.tag.as_deref())?;
            let mut next_param = 2;
            let mut query_params = vec![rusqlite::types::Value::Integer(day_start)];

            let (filters_untouched, untouched_deck_params) =
                subtree_filter_sql("c.deck_id", deck_ids, &mut next_param, "AND");
            query_params.extend(untouched_deck_params);
            let limit_untouched_param = {
                let placeholder = format!("?{}", next_param);
                next_param += 1;
                placeholder
            };
            query_params.push(rusqlite::types::Value::Integer(params.amounts.untouched));

            let due_at_param = {
                let placeholder = format!("?{}", next_param);
                next_param += 1;
                placeholder
            };
            query_params.push(rusqlite::types::Value::Integer(params.due_at));

            let (filters_learn, learn_deck_params) = subtree_filter_sql("c.deck_id", deck_ids, &mut next_param, "AND");
            query_params.extend(learn_deck_params);
            let limit_learn_param = {
                let placeholder = format!("?{}", next_param);
                next_param += 1;
                placeholder
            };
            query_params.push(rusqlite::types::Value::Integer(params.amounts.learn));

            let (filters_review, review_deck_params) =
                subtree_filter_sql("c.deck_id", deck_ids, &mut next_param, "AND");
            query_params.extend(review_deck_params);
            let limit_review_param = format!("?{}", next_param);
            next_param += 1;
            query_params.push(rusqlite::types::Value::Integer(params.amounts.review));
            let tagged = tag_filter_sql(tag.as_deref(), &mut next_param, &mut query_params);
            let tag_condition = &tagged.condition;

            // WHY: a template save makes its cards at one time, and a card's id is a hash, so without the entry's age
            // they would come in random order.
            let query = format!(
                r#"
            WITH RECURSIVE {DECK_TREE_CTES}, {DECK_CLOSURE_CTE}{tagged_cte}, {new_cards}
            SELECT * FROM (
                SELECT {CARD_COLUMNS}
                FROM {CARDS_WITH_ENTRIES}
                WHERE c.id IN (SELECT id FROM lesson_new_cards){filters_untouched}{tag_condition}
                ORDER BY c.created_at, e.created_at, e.id, c.id
                LIMIT {limit_untouched_param}
            )

            UNION ALL

            SELECT * FROM (
                SELECT {CARD_COLUMNS}
                FROM {CARDS_WITH_ENTRIES}
                WHERE {learn_due}{filters_learn}{tag_condition}
                ORDER BY c.due_at
                LIMIT {limit_learn_param}
            )

            UNION ALL

            SELECT * FROM (
                SELECT {CARD_COLUMNS}
                FROM {CARDS_WITH_ENTRIES}
                WHERE {review_due}{filters_review}{tag_condition}
                ORDER BY c.due_at
                LIMIT {limit_review_param}
            )
            "#,
                tagged_cte = tagged.cte,
                new_cards = lesson_new_cards_cte("?1"),
                learn_due = format_args!(
                    "{} AND c.is_suspended = 0 AND c.due_at < {}",
                    fsrs_sql::in_learn("c.state"),
                    due_at_param
                ),
                review_due = format_args!(
                    "{} AND c.is_suspended = 0 AND c.due_at < {}",
                    fsrs_sql::eq_review("c.state"),
                    due_at_param
                ),
            );

            let sql_params: Vec<&dyn rusqlite::ToSql> =
                query_params.iter().map(|value| value as &dyn rusqlite::ToSql).collect();
            let mut stmt = conn.prepare(&query)?;

            let cards = stmt
                .query_map(sql_params.as_slice(), get_card_row)?
                .collect::<Result<Vec<_>, _>>()?;

            Ok(cards)
        })
    })
}

fn unique_ids_in_order<'a>(ids: impl IntoIterator<Item = &'a str>) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    ids.into_iter()
        .filter(|id| seen.insert(*id))
        .map(str::to_string)
        .collect()
}

fn lesson_layouts(content: &crate::domain::templates::TemplateContent) -> Vec<LessonTemplateLayout> {
    content
        .layouts
        .iter()
        .map(|layout| LessonTemplateLayout {
            id: layout.id.clone(),
            items: layout
                .items
                .iter()
                .map(|item| LessonTemplateLayoutItem {
                    field: content.fields.iter().find(|f| f.id == item.field).cloned(),
                    operation: item.operation.clone(),
                })
                .collect(),
        })
        .collect()
}

// Twin of web `getLessonTemplates` (`libs/db-sqlite/src/lib/lessons.ts`): the lesson cards' own
// templates, `id` + `content` only — everything else is derived from content.
// INVARIANT: not the decks' current templates; a deck's template can change after its cards were
// added (CARDS.md §Relationships).
fn get_lesson_templates(db: &Database, template_ids: &[String]) -> Result<Vec<LessonTemplate>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        if template_ids.is_empty() {
            return Ok(Vec::new());
        }

        let placeholders: Vec<String> = template_ids
            .iter()
            .enumerate()
            .map(|(i, _)| format!("?{}", i + 1))
            .collect();
        let sql = format!(
            r#"
            SELECT t.id, t.content
            FROM templates t
            WHERE t.id IN ({})
            "#,
            placeholders.join(", ")
        );

        db.with_conn(|conn| {
            let params: Vec<&dyn rusqlite::ToSql> = template_ids.iter().map(|id| id as &dyn rusqlite::ToSql).collect();
            let mut stmt = conn.prepare(&sql)?;
            let templates = stmt
                .query_map(params.as_slice(), |row| {
                    let content_str: String = row.get(1)?;
                    let content: crate::domain::templates::TemplateContent = parse_json_column(1, &content_str)?;

                    Ok(LessonTemplate {
                        id: row.get(0)?,
                        layouts: lesson_layouts(&content),
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;

            Ok(templates)
        })
    })
}

// Twin of web `getLessonAlgorithms` (`libs/db-sqlite/src/lib/lessons.ts`): one DISTINCT join over
// the lesson decks, `id` + `content` only — grading reads content alone.
fn get_lesson_algorithms(db: &Database, deck_ids: &[String]) -> Result<Vec<LessonAlgorithm>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        if deck_ids.is_empty() {
            return Ok(Vec::new());
        }

        let placeholders: Vec<String> = deck_ids
            .iter()
            .enumerate()
            .map(|(i, _)| format!("?{}", i + 1))
            .collect();
        let sql = format!(
            r#"
            SELECT DISTINCT a.id, a.content
            FROM algorithms a
            JOIN decks d ON d.algorithm_id = a.id
            WHERE d.id IN ({})
            "#,
            placeholders.join(", ")
        );

        db.with_conn(|conn| {
            let params: Vec<&dyn rusqlite::ToSql> = deck_ids.iter().map(|id| id as &dyn rusqlite::ToSql).collect();
            let mut stmt = conn.prepare(&sql)?;
            let algorithms = stmt
                .query_map(params.as_slice(), |row| {
                    let content_str: String = row.get(1)?;
                    let content: AlgorithmFSRS = parse_json_column(1, &content_str)?;

                    Ok(LessonAlgorithm {
                        id: row.get(0)?,
                        content,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;

            Ok(algorithms)
        })
    })
}

pub fn get_lesson_data(db: &Database, params: &GetLessonDataParams) -> Result<Option<LessonData>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        let cards = get_lesson_cards(db, params)?;

        // INVARIANT: empty match is `None`, not an empty `LessonData`. Twin of web SQLite `null`.
        // NAPI/IPC is `Option` / `LessonData | null`. Spec: studying must not begin.
        if cards.is_empty() {
            return Ok(None);
        }

        let unique_deck_ids = unique_ids_in_order(cards.iter().map(|c| c.deck_id.as_str()));
        let unique_template_ids = unique_ids_in_order(cards.iter().map(|c| c.template_id.as_str()));

        let lesson_decks = crate::repo::decks::get_decks_by_ids(db, &unique_deck_ids)?;

        let lesson_templates = get_lesson_templates(db, &unique_template_ids)?;
        let lesson_algorithms = get_lesson_algorithms(db, &unique_deck_ids)?;

        Ok(Some(LessonData {
            cards,
            decks: lesson_decks,
            templates: lesson_templates,
            algorithms: lesson_algorithms,
        }))
    })
}

pub fn submit_lesson_result(db: &Database, data: LessonResultData) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        data.validate()?;

        let now = get_current_timestamp()?;

        db.with_transaction(|tx| {
            // WHY: a lesson grades a card as it was when the lesson loaded it. When another device graded or reset the
            // card since, this result does not build on that, and saving it would undo it on every device.
            let last_reviewed_at: Option<Option<i64>> = tx
                .query_row(
                    "SELECT last_reviewed_at FROM cards WHERE id = ?1",
                    [&data.card.id],
                    |row| row.get(0),
                )
                .optional()?;
            if last_reviewed_at.is_some_and(|stored| stored != data.review.last_reviewed_at) {
                return Err(AppError::new(
                    error_codes::DB_UPDATE,
                    Some("the card was graded or reset since the lesson loaded it".to_string()),
                ));
            }

            tx.execute(
                r#"
                UPDATE cards
                SET state = ?1, due_at = ?2, stability = ?3, stability_fast = ?4, difficulty = ?5,
                    scheduled_days = ?6, learning_steps = ?7, reps = ?8, lapses = ?9,
                    last_reviewed_at = ?10
                WHERE id = ?11
                "#,
                rusqlite::params![
                    data.card.state,
                    data.card.due_at,
                    data.card.stability,
                    data.card.stability_fast,
                    data.card.difficulty,
                    data.card.scheduled_days,
                    data.card.learning_steps,
                    data.card.reps,
                    data.card.lapses,
                    data.card.last_reviewed_at,
                    data.card.id
                ],
            )?;

            // WHY: review INSERT SQL lives in `reviews::insert_review` — single home for
            // review writes so future writers reuse the same statement.
            let review_id = reviews::insert_review(tx, &data.review, now, None)?;

            // INVARIANT: a grade publishes the new scheduling and its review in one commit, at one stamp.
            if let Some(card) = select_card(tx, &data.card.id)? {
                let mut capture = Capture::begin(tx)?;
                capture.write(
                    &card.id,
                    Some(&card.entry_id),
                    &Payload::CardScheduling(scheduling_payload(&card)),
                )?;
                capture.write(
                    &review_id,
                    None,
                    &Payload::Review(reviews::review_payload(tx, &review_id)?),
                )?;
            }

            Ok(())
        })
    })
}

fn lesson_deck_filter_sql(
    column: &str,
    deck_ids: Option<&[String]>,
    next_param: &mut i32,
    prefix: &str,
) -> (String, Vec<rusqlite::types::Value>) {
    let Some(ids) = deck_ids.filter(|ids| !ids.is_empty()) else {
        return (String::new(), Vec::new());
    };

    let placeholders: Vec<String> = ids
        .iter()
        .map(|_| {
            let placeholder = format!("?{}", *next_param);
            *next_param += 1;
            placeholder
        })
        .collect();

    (
        format!(" {prefix} {column} IN ({})", placeholders.join(", ")),
        ids.iter().map(|id| rusqlite::types::Value::Text(id.clone())).collect(),
    )
}

/// Like `lesson_deck_filter_sql`, but `column` matches the listed decks and every deck below them. The query must
/// define `deck_closure` (`DECK_CLOSURE_CTE`).
fn subtree_filter_sql(
    column: &str,
    deck_ids: Option<&[String]>,
    next_param: &mut i32,
    prefix: &str,
) -> (String, Vec<rusqlite::types::Value>) {
    let (filter, params) = lesson_deck_filter_sql("k.ancestor", deck_ids, next_param, "WHERE");
    if params.is_empty() {
        return (filter, params);
    }
    (
        format!(" {prefix} {column} IN (SELECT k.id FROM deck_closure k{filter})"),
        params,
    )
}

/// The stored spellings that match the lesson's tag, as a JSON array; `None` without a tag.
// WHY: the match ignores case by Unicode (`is_tag_match`), and SQLite's `lower` folds ASCII only, so it runs here over
// the stored spellings, and SQL compares them exactly.
fn tag_spellings_json(conn: &rusqlite::Connection, tag: Option<&str>) -> Result<Option<String>, AppError> {
    let Some(tag) = tag.filter(|tag| !tag.is_empty()) else {
        return Ok(None);
    };
    let spellings: Vec<String> = conn
        .prepare("SELECT DISTINCT t.value FROM entries e JOIN json_each(e.tags) t")?
        .query_map([], |row| row.get::<_, String>(0))?
        .filter(|spelling| spelling.as_ref().map_or(true, |spelling| is_tag_match(spelling, tag)))
        .collect::<Result<_, _>>()?;
    Ok(Some(serde_json::to_string(&spellings)?))
}

/// The lesson's tag filter: `cte` defines `tagged_entries(id)` after a comma, and `condition` keeps a card `c` of one
/// of them after an ` AND `. Both are empty without a tag; with one, its parameter is pushed onto `params`.
struct TagFilter {
    cte: String,
    condition: String,
}

fn tag_filter_sql(
    spellings: Option<&str>,
    next_param: &mut i32,
    params: &mut Vec<rusqlite::types::Value>,
) -> TagFilter {
    let Some(spellings) = spellings else {
        return TagFilter {
            cte: String::new(),
            condition: String::new(),
        };
    };
    let placeholder = format!("?{}", *next_param);
    *next_param += 1;
    params.push(rusqlite::types::Value::Text(spellings.to_string()));
    TagFilter {
        cte: format!(
            ", tagged_entries(id) AS (
                SELECT DISTINCT e.id FROM entries e JOIN json_each(e.tags) t
                WHERE t.value IN (SELECT value FROM json_each({placeholder}))
            )"
        ),
        condition: " AND c.entry_id IN (SELECT id FROM tagged_entries)".to_string(),
    }
}
