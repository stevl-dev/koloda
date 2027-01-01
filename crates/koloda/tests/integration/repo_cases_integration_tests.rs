//! Runs the shared repository cases (`tests/repo-cases/`) over the `koloda` repos.
//! Vitest runs the same files over `@koloda/db-sqlite`.

use koloda::app::db::Database;
use koloda::app::error::AppError;
use koloda::domain::cards::GetCardsParams;
use koloda::domain::entries::InsertEntryData;
use koloda::domain::reviews::GetReviewsData;
use koloda::domain::settings::SettingsName;
use koloda::domain::statistics::GetStatisticsData;
use koloda::repo::{
    algorithms, cards, conversations, decks, entries, lessons, reviews, settings, statistics, templates,
};
use rusqlite::types::Value as SqlValue;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::common::repo_cases::{
    repo_tables, require, require_ok, seed_defaults, timestamps_as_ms, Names, Outcome, RepoCase,
};
use crate::common::test_db;

const SEED_TIME: i64 = 1_700_000_000_000;

#[test]
fn repository_cases_hold_on_desktop() {
    let defaults = seed_defaults();
    let mut failures = Vec::new();
    for table in repo_tables() {
        for case in &table.cases {
            let observed = run_case(&table.operation, case, &defaults);
            if !case.expect.holds(&observed) {
                failures.push(format!(
                    "{} / {} / {}\n  expected: {}\n  observed: {}",
                    table.file, table.operation, case.name, case.expect, observed
                ));
            }
        }
    }
    assert!(
        failures.is_empty(),
        "{} case(s) failed:\n{}",
        failures.len(),
        failures.join("\n")
    );
}

fn run_case(operation: &str, case: &RepoCase, defaults: &Map<String, Value>) -> Outcome {
    let db = test_db();
    let names = seed(&db, case, defaults);
    let input = names.resolve(case.input.clone());
    let result = require(call(&db, operation, &input), || {
        format!("no desktop adapter for operation `{operation}`")
    });
    match result {
        Ok(value) => Outcome::Returns(names.rename(timestamps_as_ms(value))),
        Err(error) => Outcome::Code(error.code),
    }
}

fn call(db: &Database, operation: &str, input: &Value) -> Option<Result<Value, AppError>> {
    match operation {
        "getAlgorithms" => Some(json(algorithms::get_algorithms(db))),
        "getAlgorithm" => Some(json(algorithms::get_algorithm(db, str_field(input, "id")))),
        // WHY: web `getDecks` takes an optional id filter; desktop splits it into two calls.
        "getDecks" => Some(json(match input.get("ids") {
            Some(ids) => decks::get_decks_by_ids(
                db,
                &require_ok(serde_json::from_value::<Vec<String>>(ids.clone()), "input `ids`"),
            ),
            None => decks::get_decks(db),
        })),
        "getDeck" => Some(json(decks::get_deck(db, str_field(input, "id")))),
        "addDeck" => Some(json(decks::add_deck(
            db,
            require_ok(parse(input["data"].clone()), "data"),
        ))),
        // WHY: a move can change another deck's parent, so the adapter also returns every deck after it.
        "updateDeck" => Some(
            decks::update_deck(db, require_ok(parse(input["data"].clone()), "data")).and_then(|deck| {
                Ok(serde_json::json!({ "deck": json(Ok(deck))?, "decks": json(decks::get_decks(db))? }))
            }),
        ),
        "deleteDeck" => Some(
            decks::delete_deck(db, require_ok(parse(input["data"].clone()), "data"))
                .and_then(|()| left_after_delete(db)),
        ),
        "getDeckSubtreeTotals" => Some(json(decks::get_deck_subtree_totals(db, str_field(input, "id")))),
        "getLessons" => Some(json(lessons::get_lessons(
            db,
            require_ok(parse(input.clone()), "input"),
        ))),
        "getLessonCards" => Some(json(lessons::get_lesson_cards(
            db,
            &require_ok(parse(input.clone()), "input"),
        ))),
        "submitLessonResult" => Some(
            lessons::submit_lesson_result(db, require_ok(parse(input["data"].clone()), "data"))
                .and_then(|()| rows_after_write(db)),
        ),
        "getConversations" => Some(json(conversations::get_conversations(db))),
        "getConversation" => Some(json(conversations::get_conversation(db, str_field(input, "id")))),
        "getCards" => Some(json({
            let params: GetCardsParams = require_ok(parse(input.clone()), "input");
            cards::get_cards(db, &params.deck_id, params.with_subdecks == Some(true))
        })),
        "getCardReviewTotals" => Some(json({
            let params: GetCardsParams = require_ok(parse(input.clone()), "input");
            reviews::get_card_review_totals(db, &params.deck_id, params.with_subdecks == Some(true))
        })),
        "getStatistics" => Some(json(statistics::get_statistics(
            db,
            require_ok(parse::<GetStatisticsData>(input.clone()), "input"),
        ))),
        "getTemplates" => Some(json(templates::get_templates(db))),
        "getTemplate" => Some(json(templates::get_template(db, str_field(input, "id")))),
        "addEntry" => Some(json(entries::add_entry(
            db,
            require_ok(parse(input["data"].clone()), "data"),
        ))),
        "updateEntry" => Some(json(entries::update_entry(
            db,
            require_ok(parse(input["data"].clone()), "data"),
        ))),
        "updateEntriesTags" => Some(
            entries::update_entries_tags(db, require_ok(parse(input["data"].clone()), "data"))
                .and_then(|()| tags_after_update(db)),
        ),
        "getTags" => Some(json(entries::get_tags(db))),
        "deleteEntries" => Some(
            entries::delete_entries(db, require_ok(parse(input["data"].clone()), "data"))
                .and_then(|()| rows_after_write(db)),
        ),
        "resetCardsProgress" => Some(
            cards::reset_cards_progress(db, require_ok(parse(input["data"].clone()), "data"))
                .and_then(|()| rows_after_write(db)),
        ),
        "setCardsDueDate" => Some(
            cards::set_cards_due_date(db, require_ok(parse(input["data"].clone()), "data"))
                .and_then(|()| cards_and_reviews(db, str_field(input, "deckId"))),
        ),
        "setCardsSuspended" => Some(
            cards::set_cards_suspended(db, require_ok(parse(input["data"].clone()), "data"))
                .and_then(|()| cards_and_reviews(db, str_field(input, "deckId"))),
        ),
        "setSettingsValues" => Some(
            settings::set_settings_values(db, require_ok(parse(input.clone()), "input"))
                .and_then(|replaced| settings_after_write(db, &replaced)),
        ),
        _ => None,
    }
}

/// The values a settings write replaced, the rows it saved, and both rows after it.
fn settings_after_write(db: &Database, replaced: &[Value]) -> Result<Value, AppError> {
    let learning = settings::get_settings(db, SettingsName::Learning)?;
    let interface = settings::get_settings(db, SettingsName::Interface)?;
    // WHY: a seed step inserts its row, which leaves `updated_at` unset, so a stamp means the write saved the row.
    let saved: Vec<SettingsName> = [&learning, &interface]
        .into_iter()
        .flatten()
        .filter(|row| row.updated_at.is_some())
        .map(|row| row.name)
        .collect();
    let mut learning = learning.map(|row| row.content);
    // WHY: a result's `At` fields are read as timestamps, and `dayStartsAt` is a time of day.
    if let Some(content) = learning.as_mut().and_then(Value::as_object_mut) {
        content.remove("dayStartsAt");
    }
    Ok(serde_json::json!({
        "replaced": replaced,
        "saved": saved,
        "learning": learning,
        "interface": interface.map(|row| row.content),
    }))
}

/// What a delete left, since it returns nothing: the decks' ids in list order, and how many cards and reviews.
fn left_after_delete(db: &Database) -> Result<Value, AppError> {
    let decks: Vec<String> = decks::get_decks(db)?.into_iter().map(|deck| deck.id).collect();
    let count = |table: &str| {
        db.with_conn(|conn| {
            Ok(conn.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| row.get::<_, i64>(0))?)
        })
    };
    Ok(serde_json::json!({ "decks": decks, "cards": count("cards")?, "reviews": count("reviews")? }))
}

/// What a card write left, since it returns nothing: entries, cards with their progress, and each review's card,
/// all in id order.
fn rows_after_write(db: &Database) -> Result<Value, AppError> {
    db.with_conn(|conn| {
        let column = |sql: &str| -> Result<Vec<String>, AppError> {
            Ok(conn
                .prepare(sql)?
                .query_map([], |row| row.get::<_, String>(0))?
                .collect::<Result<Vec<_>, _>>()?)
        };
        let cards = conn
            .prepare("SELECT id, state, due_at, reps, lapses FROM cards ORDER BY entry_id, created_at, id")?
            .query_map([], |row| {
                Ok(serde_json::json!({
                    "id": row.get::<_, String>(0)?,
                    "state": row.get::<_, i64>(1)?,
                    "dueAt": row.get::<_, Option<i64>>(2)?,
                    "reps": row.get::<_, i64>(3)?,
                    "lapses": row.get::<_, i64>(4)?,
                }))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(serde_json::json!({
            "entries": column("SELECT id FROM entries ORDER BY id")?,
            "cards": cards,
            "reviews": column("SELECT card_id FROM reviews ORDER BY id")?,
        }))
    })
}

/// The deck's cards in list order, and their reviews in the same order.
fn cards_and_reviews(db: &Database, deck_id: &str) -> Result<Value, AppError> {
    let cards = cards::get_cards(db, deck_id, false)?;
    let mut rows = Vec::new();
    for card in &cards {
        rows.extend(reviews::get_reviews(
            db,
            GetReviewsData {
                card_id: card.id.clone(),
            },
        )?);
    }
    Ok(serde_json::json!({ "cards": cards, "reviews": rows }))
}

/// What a tag update left, since it returns nothing: each entry's tags, in id order.
fn tags_after_update(db: &Database) -> Result<Value, AppError> {
    let tags = db.with_conn(|conn| {
        let rows = conn
            .prepare("SELECT tags FROM entries ORDER BY id")?
            .query_map([], |row| row.get::<_, String>(0))?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })?;
    Ok(Value::Array(
        tags.iter()
            .map(|text| serde_json::from_str(text).expect("stored tags are JSON"))
            .collect(),
    ))
}

fn json<T: Serialize>(result: Result<T, AppError>) -> Result<Value, AppError> {
    result.map(|value| serde_json::to_value(value).expect("repo result should serialize"))
}

fn str_field<'a>(input: &'a Value, key: &str) -> &'a str {
    require(input.get(key).and_then(Value::as_str), || {
        format!("input `{key}` should be a string")
    })
}

fn seed(db: &Database, case: &RepoCase, defaults: &Map<String, Value>) -> Names {
    let mut names = Names::default();
    let mut stored_rows = Vec::new();
    for (index, step) in case.seed.iter().enumerate() {
        let mut fields = step.clone();
        let kind = fields.remove("add");
        let kind = require(kind.as_ref().and_then(Value::as_str), || {
            format!("{}: a seed step names its `add` kind", case.name)
        });
        let name = fields
            .remove("as")
            .map(|name| name.as_str().expect("`as` should be a string").to_string());
        let created_at = fields
            .remove("createdAt")
            .map_or(SEED_TIME + 1000 * index as i64, |at| {
                at.as_i64().expect("`createdAt` should be epoch ms")
            });
        let stored = fields.remove("stored").unwrap_or_else(|| Value::Object(Map::new()));
        let card_names = fields.remove("cards");

        let base = defaults.get(kind).and_then(Value::as_object);
        let mut data = require(base, || format!("{}: no seed kind `{kind}`", case.name)).clone();
        data.extend(
            names
                .resolve(Value::Object(fields))
                .as_object()
                .expect("resolved step")
                .clone(),
        );

        let (table, added) = require(add(db, kind, Value::Object(data)), || {
            format!("{}: no seed kind `{kind}`", case.name)
        });
        let id = require_ok(added, &format!("{}: seed step `{kind}`", case.name));
        // WHY: rows added in the same millisecond would tie on `created_at`, and lists order by it. A card's entry
        // takes the card's time, as card lists order by the entry first.
        store_columns(
            db,
            table,
            &id,
            std::iter::once(("created_at", SqlValue::Integer(created_at))),
        );
        if table == "cards" {
            db.with_conn(|conn| {
                conn.execute(
                    "UPDATE entries SET created_at = ?1 WHERE id = (SELECT entry_id FROM cards WHERE id = ?2)",
                    rusqlite::params![created_at, id],
                )?;
                Ok(())
            })
            .expect("the card's entry should take its time");
        }
        if table == "entries" {
            let card_ids = db
                .with_conn(|conn| {
                    conn.execute(
                        "UPDATE cards SET created_at = ?1 WHERE entry_id = ?2",
                        rusqlite::params![created_at, id],
                    )?;
                    let mut stmt = conn.prepare("SELECT id FROM cards WHERE entry_id = ?1 ORDER BY id")?;
                    let ids = stmt
                        .query_map([&id], |row| row.get::<_, String>(0))?
                        .collect::<Result<Vec<_>, _>>()?;
                    Ok(ids)
                })
                .expect("the entry's cards should take its time");
            let card_names = card_names.map_or_else(Vec::new, |value| {
                serde_json::from_value::<Vec<String>>(value).expect("`cards` should list names")
            });
            assert_eq!(
                card_names.len(),
                card_ids.len(),
                "{}: an entry step names each card the entry made",
                case.name
            );
            for (card_name, card_id) in card_names.into_iter().zip(card_ids) {
                names.insert(&card_name, card_id);
            }
        }
        stored_rows.push((table, id.clone(), stored));
        if let Some(name) = name {
            names.insert(&name, id);
        }
    }
    // WHY: `stored` holds what the repos refuse to write, for cases about reading such a row.
    // It is written once every step has run, so it can name a row a later step adds, as a deck cycle needs.
    for (table, id, stored) in stored_rows {
        let stored = names.resolve(stored);
        let stored = stored.as_object().expect("`stored` should be an object");
        store_columns(
            db,
            table,
            &id,
            stored.iter().map(|(column, value)| (column.as_str(), sql_value(value))),
        );
    }
    names
}

fn add(db: &Database, kind: &str, data: Value) -> Option<(&'static str, Result<String, String>)> {
    let code = |error: AppError| error.code;
    match kind {
        "algorithm" => Some((
            "algorithms",
            parse(data).and_then(|data| algorithms::add_algorithm(db, data).map(|row| row.id).map_err(code)),
        )),
        "template" => Some((
            "templates",
            parse(data).and_then(|data| templates::add_template(db, data).map(|row| row.id).map_err(code)),
        )),
        "deck" => Some((
            "decks",
            parse(data).and_then(|data| decks::add_deck(db, data).map(|row| row.id).map_err(code)),
        )),
        "card" => Some(("cards", add_card(db, data))),
        "entry" => Some((
            "entries",
            parse::<InsertEntryData>(data)
                .and_then(|data| entries::add_entry(db, data).map(|row| row.id).map_err(code)),
        )),
        "conversation" => Some((
            "conversations",
            parse(data).and_then(|data| {
                conversations::set_conversation(db, data)
                    .map(|row| row.id)
                    .map_err(code)
            }),
        )),
        "settings" => Some((
            "settings",
            parse::<SettingsSeed>(data).and_then(|seed| {
                settings::set_settings(db, seed.name, seed.content)
                    .map(|row| row.id.to_string())
                    .map_err(code)
            }),
        )),
        "review" => Some(("reviews", add_review(db, data))),
        _ => None,
    }
}

#[derive(Deserialize)]
struct SettingsSeed {
    name: SettingsName,
    content: Value,
}

#[derive(Deserialize)]
struct ReviewSeed {
    card: Map<String, Value>,
    #[serde(flatten)]
    review: Map<String, Value>,
}

// WHY: a review is written only with its card's new scheduling, so the step's `card` is that scheduling,
// and the submit stamps no id back; the newest row for the card is the one just added.
fn add_review(db: &Database, data: Value) -> Result<String, String> {
    let ReviewSeed { mut card, review } = parse(data)?;
    let card_id = review.get("cardId").cloned().unwrap_or(Value::Null);
    card.insert("id".into(), card_id.clone());
    let result = parse(serde_json::json!({ "card": card, "review": review }))?;
    lessons::submit_lesson_result(db, result).map_err(|error| error.code)?;
    db.with_conn(|conn| {
        conn.query_row(
            "SELECT id FROM reviews WHERE card_id = ?1 ORDER BY rowid DESC LIMIT 1",
            [card_id.as_str()],
            |row| row.get(0),
        )
        .map_err(AppError::from)
    })
    .map_err(|error| error.code)
}

/// The card step's progress fields and the columns they set.
const CARD_PROGRESS: [(&str, &str); 10] = [
    ("state", "state"),
    ("dueAt", "due_at"),
    ("stability", "stability"),
    ("stabilityFast", "stability_fast"),
    ("difficulty", "difficulty"),
    ("scheduledDays", "scheduled_days"),
    ("learningSteps", "learning_steps"),
    ("reps", "reps"),
    ("lapses", "lapses"),
    ("lastReviewedAt", "last_reviewed_at"),
];

// WHY: a card step adds an entry on a one-layout template and names its one card. No write takes progress, so the
// step's progress fields are written onto the card with plain SQL.
fn add_card(db: &Database, data: Value) -> Result<String, String> {
    let entry = entries::add_entry(db, parse::<InsertEntryData>(data.clone())?).map_err(|error| error.code)?;
    let card_id: String = db
        .with_conn(|conn| {
            Ok(
                conn.query_row("SELECT id FROM cards WHERE entry_id = ?1", [&entry.id], |row| {
                    row.get(0)
                })?,
            )
        })
        .map_err(|error: AppError| error.code)?;
    let progress = CARD_PROGRESS
        .into_iter()
        .filter_map(|(field, column)| data.get(field).map(|value| (column, sql_value(value))));
    store_columns(db, "cards", &card_id, progress);
    Ok(card_id)
}

fn parse<T: serde::de::DeserializeOwned>(data: Value) -> Result<T, String> {
    serde_json::from_value(data).map_err(|error| error.to_string())
}

fn store_columns<'a>(db: &Database, table: &str, id: &str, columns: impl Iterator<Item = (&'a str, SqlValue)>) {
    db.with_conn(|conn| {
        for (column, value) in columns {
            conn.execute(
                &format!("UPDATE {table} SET {column} = ?1 WHERE id = ?2"),
                rusqlite::params![value, id],
            )?;
        }
        Ok(())
    })
    .expect("seeded row should take its stored columns");
}

fn sql_value(value: &Value) -> SqlValue {
    match value {
        Value::Null => SqlValue::Null,
        Value::Bool(flag) => SqlValue::Integer(i64::from(*flag)),
        Value::Number(number) => number.as_i64().map_or_else(
            || SqlValue::Real(number.as_f64().expect("a JSON number")),
            SqlValue::Integer,
        ),
        Value::String(text) => SqlValue::Text(text.clone()),
        Value::Array(_) | Value::Object(_) => SqlValue::Text(value.to_string()),
    }
}
