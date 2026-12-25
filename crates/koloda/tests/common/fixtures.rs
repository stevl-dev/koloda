#![allow(dead_code, reason = "shared fixtures are not all used by every including test")]

use koloda::app::db::Database;
use koloda::domain::algorithms::InsertAlgorithmData;
use koloda::domain::algorithms_fsrs::AlgorithmFSRS;
use koloda::domain::cards::UpdateCardProgress;
use koloda::domain::decks::InsertDeckData;
use koloda::domain::entries::InsertEntryData;
use koloda::domain::lessons::LessonResultData;
use koloda::domain::reviews::InsertReviewData;
use koloda::domain::templates::InsertTemplateData;
use koloda::repo::{algorithms, cards, decks, entries, lessons, templates};

use crate::common::fsrs_scheduler_cases::fsrs_scheduler_cases;
use crate::common::{card_content, fsrs_algorithm_content, reverse_template_content, simple_template_content};

/// FSRS-7 weights unlike the default ones, as an optimizer might fit them.
pub const FOUND_WEIGHTS: &str = "0.1104, 2.2395, 3.9221, 11.7841, 6.1686, 0.6457, 3.6807, 1.9795, 0, 1.3826, \
                                 0.7024, 0.5999, 0.8146, 0.6398, 1, 1.3207, 0.6707, 3.8668, 0.4416, 0.0934, 1.8631, \
                                 0.6162, 1.0869, 0.1567, 0.0801, 0.2421, 0.9464, 0.1433, 0.7145, 0, 0.5667, 0.3734, \
                                 0.5333, 0.3048";

pub fn add_algorithm_with_weights(db: &Database, title: &str, weights: &str) -> String {
    let algorithm = algorithms::add_algorithm(
        db,
        InsertAlgorithmData {
            title: title.to_string(),
            content: AlgorithmFSRS {
                weights: weights.to_string(),
                ..fsrs_algorithm_content()
            },
        },
    )
    .expect("algorithm should be created");

    algorithm.id
}

pub fn add_algorithm(db: &Database, title: &str) -> String {
    let algorithm = algorithms::add_algorithm(
        db,
        InsertAlgorithmData {
            title: title.to_string(),
            content: fsrs_algorithm_content(),
        },
    )
    .expect("algorithm should be created");

    algorithm.id
}

pub fn add_template(db: &Database, title: &str) -> String {
    let template = templates::add_template(
        db,
        InsertTemplateData {
            title: title.to_string(),
            content: simple_template_content(),
        },
    )
    .expect("template should be created");

    template.id
}

/// Adds a template whose second layout shows the back: an entry with a back makes two cards.
pub fn add_reverse_template(db: &Database, title: &str) -> String {
    let template = templates::add_template(
        db,
        InsertTemplateData {
            title: title.to_string(),
            content: reverse_template_content(),
        },
    )
    .expect("template should be created");

    template.id
}

pub fn add_deck(db: &Database, algorithm_id: &str, template_id: &str, title: &str) -> String {
    let deck = decks::add_deck(
        db,
        InsertDeckData {
            title: title.to_string(),
            algorithm_id: algorithm_id.to_string(),
            template_id: template_id.to_string(),
            parent_id: None,
        },
    )
    .expect("deck should be created");

    deck.id
}

pub fn add_entry(db: &Database, deck_id: &str, template_id: &str, front: &str) -> String {
    let entry = entries::add_entry(
        db,
        InsertEntryData {
            deck_id: deck_id.to_string(),
            template_id: template_id.to_string(),
            content: card_content(front, "answer"),
            source_id: None,
            tags: None,
        },
    )
    .expect("entry should be created");

    entry.id
}

/// Adds an entry on a one-layout template and returns its one card's id.
pub fn add_card(db: &Database, deck_id: &str, template_id: &str, front: &str) -> String {
    let entry_id = add_entry(db, deck_id, template_id, front);
    let mut cards = entry_card_ids(db, &entry_id);
    assert_eq!(cards.len(), 1, "a one-layout entry makes one card");
    cards.remove(0)
}

/// The ids of entry `entry_id`'s cards, oldest first.
pub fn entry_card_ids(db: &Database, entry_id: &str) -> Vec<String> {
    db.with_conn(|conn| {
        let ids = conn
            .prepare("SELECT id FROM cards WHERE entry_id = ?1 ORDER BY created_at, id")?
            .query_map([entry_id], |row| row.get(0))?
            .collect::<Result<_, _>>()?;
        Ok(ids)
    })
    .expect("card ids should read")
}

/// The id of card `card_id`'s entry.
pub fn card_entry_id(db: &Database, card_id: &str) -> String {
    db.with_conn(|conn| Ok(conn.query_row("SELECT entry_id FROM cards WHERE id = ?1", [card_id], |row| row.get(0))?))
        .expect("card should exist")
}

/// Edits the content of card `card_id`'s entry, as editing a card in the app does.
pub fn edit_card_entry(db: &Database, card_id: &str, content: koloda::domain::entries::EntryContent) {
    entries::update_entry(
        db,
        koloda::domain::entries::UpdateEntryData {
            id: card_entry_id(db, card_id),
            values: koloda::domain::entries::UpdateEntryValues { content, tags: None },
        },
    )
    .expect("entry should update");
}

/// Deletes card `card_id`'s entry, with all its cards, as deleting a card in the app does.
pub fn delete_card_entry(db: &Database, card_id: &str) {
    entries::delete_entries(
        db,
        koloda::domain::entries::DeleteEntriesData {
            ids: vec![card_entry_id(db, card_id)],
        },
    )
    .expect("entry should delete");
}

/// Writes scheduling values straight into a card row, as a graded card holds them.
pub fn set_card_scheduling(db: &Database, card_id: &str, state: i32, stability: f64, reps: i32) {
    db.with_conn(|conn| {
        conn.execute(
            "UPDATE cards SET state = ?2, stability = ?3, reps = ?4 WHERE id = ?1",
            rusqlite::params![card_id, state, stability, reps],
        )?;
        Ok(())
    })
    .expect("card scheduling should update");
}

pub fn insert_card_row(
    db: &Database,
    deck_id: &str,
    template_id: &str,
    state: i32,
    due_at: Option<i64>,
    created_at: i64,
) -> String {
    let content = serde_json::to_string(&card_content("q", "a")).expect("content should serialize");
    let id = koloda::app::utility::generate_uuidv7();
    db.with_conn(|conn| {
        conn.execute(
            r#"
            INSERT INTO entries (id, deck_id, template_id, source_id, content, created_at, updated_at)
            VALUES (?1, ?2, ?3, NULL, ?4, ?5, NULL)
            "#,
            rusqlite::params![id, deck_id, template_id, content, created_at],
        )?;
        conn.execute(
            r#"
            INSERT INTO cards (id, entry_id, deck_id, layout_id, state, due_at, stability, difficulty,
                              scheduled_days, learning_steps, reps, lapses, last_reviewed_at, created_at)
            SELECT ?1, ?1, ?2, json_extract(t.content, '$.layouts[0].id'), ?4, ?5, 0, 0, 0, 0, 0, 0, NULL, ?6
            FROM templates t WHERE t.id = ?3
            "#,
            rusqlite::params![id, deck_id, template_id, state, due_at, created_at],
        )?;
        Ok(id)
    })
    .expect("card row should insert")
}

pub fn insert_review_row(db: &Database, card_id: &str, state: i32, is_ignored: i32, reviewed_at: i64) {
    db.with_conn(|conn| {
        conn.execute(
            r#"
            INSERT INTO reviews (id, card_id, rating, state, due_at, reviewed_at, stability, difficulty,
                                scheduled_days, learning_steps, time, is_ignored, created_at)
            VALUES (?1, ?2, 3, ?3, 1900000000000, ?5, 1.0, 5.0, 0, 0, 10, ?4, ?5)
            "#,
            rusqlite::params![
                koloda::app::utility::generate_uuidv7(),
                card_id,
                state,
                is_ignored,
                reviewed_at
            ],
        )?;
        Ok(())
    })
    .expect("review row should insert");
}

/// A card in Review graded Good at each of `reviewed_at`, with stored memory `[1, 1, 5]`, due a day after the last.
/// `is_complete` false leaves out the first review, from New, as a card whose history the app does not hold.
pub fn add_graded_card(
    db: &Database,
    deck_id: &str,
    template_id: &str,
    reviewed_at: &[i64],
    is_complete: bool,
) -> String {
    let id = add_card(db, deck_id, template_id, "graded");
    let last = *reviewed_at.last().expect("a graded card has reviews");
    db.with_conn(|conn| {
        conn.execute(
            r#"
            UPDATE cards
            SET state = 2, due_at = ?1, stability = 1, stability_fast = 1, difficulty = 5, scheduled_days = 1,
                reps = ?2, last_reviewed_at = ?3
            WHERE id = ?4
            "#,
            rusqlite::params![last + 86_400_000, reviewed_at.len(), last, id],
        )?;
        Ok(())
    })
    .expect("card schedule should update");
    for (index, &at) in reviewed_at.iter().enumerate() {
        if index == 0 && !is_complete {
            continue;
        }
        insert_review_row(db, &id, if index == 0 { 0 } else { 2 }, 0, at);
    }
    id
}

/// Grades a card in a lesson at `at`, which leaves it in Review with `memory`: stability, fast stability, and difficulty.
pub fn grade_card(db: &Database, card_id: &str, rating: i32, at: i64, memory: [f64; 3]) {
    let stored = cards::get_card(db, card_id).expect("card reads").expect("card exists");
    let [stability, stability_fast, difficulty] = memory;
    let due_at = at + 86_400_000;
    lessons::submit_lesson_result(
        db,
        LessonResultData {
            card: UpdateCardProgress {
                id: card_id.to_string(),
                state: 2,
                due_at,
                stability,
                stability_fast,
                difficulty,
                scheduled_days: 1.0,
                learning_steps: 0,
                reps: stored.reps + 1,
                lapses: 0,
                last_reviewed_at: Some(at),
            },
            review: InsertReviewData {
                card_id: card_id.to_string(),
                rating,
                state: stored.state,
                due_at,
                last_reviewed_at: stored.last_reviewed_at,
                reviewed_at: at,
                stability,
                stability_fast,
                difficulty,
                scheduled_days: 1.0,
                learning_steps: 0,
                time: 10,
                is_ignored: false,
            },
        },
    )
    .expect("grade saves");
}

/// An algorithm with the weights of `fsrs-scheduler.json`, and a deck using it with a card for each of the file's
/// histories under those weights, holding the memory ts-fsrs stores for it.
pub struct StudiedDeck {
    pub algorithm: String,
    pub template: String,
    pub deck: String,
    pub cards: Vec<String>,
}

pub fn add_studied_deck(db: &Database) -> StudiedDeck {
    let cases = fsrs_scheduler_cases();
    let algorithm = add_algorithm_with_weights(db, "Studied", &cases.weights(&[]));
    let template = add_template(db, "Basic");
    let deck = add_deck(db, &algorithm, &template, "Studied");
    let histories = cases.memory.iter().filter(|case| case.weight_changes.is_empty());
    let cards = histories
        .map(|case| {
            let card = add_card(db, &deck, &template, &case.name);
            for &(ms, rating) in &case.grades {
                grade_card(db, &card, rating, 1_767_261_600_000 + ms, case.stored);
            }
            card
        })
        .collect();
    StudiedDeck {
        algorithm,
        template,
        deck,
        cards,
    }
}

pub fn add_conversation(db: &Database, id: &str, state: serde_json::Value) -> String {
    use koloda::domain::conversations::SetConversationInput;
    use koloda::repo::conversations;

    conversations::set_conversation(
        db,
        SetConversationInput {
            id: id.to_string(),
            state,
            title: None,
            updated_at: None,
            has_turns: false,
            is_unread: false,
        },
    )
    .expect("conversation should be created");

    id.to_string()
}
