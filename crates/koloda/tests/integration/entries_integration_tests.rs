use koloda::app::db::Database;
use koloda::app::error::error_codes;
use koloda::domain::cards::{CardContent, CardContentField};
use koloda::domain::entries::{DeleteEntriesData, Entry, InsertEntryData, UpdateEntryData, UpdateEntryValues};
use koloda::domain::reviews::GetReviewsData;
use koloda::repo::{cards, entries, reviews};

use crate::common::fixtures::{
    add_algorithm, add_deck, add_entry, add_reverse_template, add_template, entry_card_ids, insert_review_row,
};
use crate::common::{card_content, test_db, FIRST_LAYOUT_ID, SECOND_LAYOUT_ID};

const MISSING_ID: &str = "01900000-0000-7000-8000-0000000f423f";

fn insert_data(deck_id: &str, template_id: &str, content: CardContent) -> InsertEntryData {
    InsertEntryData {
        deck_id: deck_id.to_string(),
        template_id: template_id.to_string(),
        content,
        source_id: None,
        tags: None,
    }
}

fn update(db: &Database, id: &str, content: CardContent) -> Result<Entry, koloda::app::error::AppError> {
    entries::update_entry(
        db,
        UpdateEntryData {
            id: id.to_string(),
            values: UpdateEntryValues { content, tags: None },
        },
    )
}

/// The layout ids of entry `entry_id`'s cards, oldest first.
fn card_layouts(db: &Database, entry_id: &str) -> Vec<String> {
    entry_card_ids(db, entry_id)
        .iter()
        .map(|id| {
            cards::get_card(db, id)
                .expect("card should read")
                .expect("card should exist")
                .layout_id
        })
        .collect()
}

struct Setup {
    db: Database,
    deck_id: String,
    template_id: String,
}

fn setup(reverse: bool) -> Setup {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = if reverse {
        add_reverse_template(&db, "Reverse")
    } else {
        add_template(&db, "Basic")
    };
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");
    Setup {
        db,
        deck_id,
        template_id,
    }
}

#[test]
fn add_entry_round_trips_every_field() {
    let Setup {
        db,
        deck_id,
        template_id,
    } = setup(false);
    let content = card_content("question", "answer");

    let added = entries::add_entry(
        &db,
        InsertEntryData {
            source_id: Some("anki:1234567890".to_string()),
            tags: Some(vec!["japanese::grammar".to_string()]),
            ..insert_data(&deck_id, &template_id, content.clone())
        },
    )
    .expect("entry should be created");
    let stored = entries::get_entry(&db, &added.id).unwrap().expect("entry should exist");

    assert!(stored.created_at > 0, "created_at is stamped at insert");
    assert_eq!(
        stored,
        Entry {
            id: added.id.clone(),
            deck_id,
            template_id,
            source_id: Some("anki:1234567890".to_string()),
            content,
            tags: vec!["japanese::grammar".to_string()],
            created_at: stored.created_at,
            updated_at: None,
        }
    );
    assert_eq!(added, stored);
}

#[test]
fn an_entry_on_a_two_layout_template_makes_a_card_per_layout_that_shows_something() {
    let cases = [
        ("both sides filled", "answer", vec![FIRST_LAYOUT_ID, SECOND_LAYOUT_ID]),
        ("the back empty", "", vec![FIRST_LAYOUT_ID]),
        ("the back whitespace", "  \n", vec![FIRST_LAYOUT_ID]),
    ];
    for (name, back, layouts) in cases {
        let Setup {
            db,
            deck_id,
            template_id,
        } = setup(true);

        let entry = entries::add_entry(&db, insert_data(&deck_id, &template_id, card_content("question", back)))
            .expect("entry should be created");

        assert_eq!(card_layouts(&db, &entry.id), layouts, "{name}");
        for card_id in entry_card_ids(&db, &entry.id) {
            let card = cards::get_card(&db, &card_id).unwrap().unwrap();
            assert_eq!(
                (card.entry_id, card.deck_id, card.template_id, card.content, card.state),
                (
                    entry.id.clone(),
                    deck_id.clone(),
                    template_id.clone(),
                    entry.content.clone(),
                    0
                ),
                "{name}: a card reads its entry and starts New"
            );
        }
    }
}

#[test]
fn an_entry_that_makes_no_card_is_rejected() {
    let Setup {
        db,
        deck_id,
        template_id,
    } = setup(false);

    let result = entries::add_entry(&db, insert_data(&deck_id, &template_id, card_content("  ", "answer")));

    assert_eq!(
        result.unwrap_err().code,
        error_codes::VALIDATION_ENTRIES_CONTENT_NO_CARDS
    );
    assert!(cards::get_cards(&db, &deck_id, false).unwrap().is_empty());
}

#[test]
fn an_edit_that_fills_the_second_layout_creates_its_card() {
    let Setup {
        db,
        deck_id,
        template_id,
    } = setup(true);
    let entry = entries::add_entry(&db, insert_data(&deck_id, &template_id, card_content("question", "")))
        .expect("entry should be created");
    let first_card = entry_card_ids(&db, &entry.id).remove(0);

    let edited = update(&db, &entry.id, card_content("question", "answer")).expect("edit should succeed");

    assert!(edited.updated_at.is_some(), "an edit stamps the update time");
    assert_eq!(card_layouts(&db, &entry.id), [FIRST_LAYOUT_ID, SECOND_LAYOUT_ID]);
    assert_eq!(entry_card_ids(&db, &entry.id)[0], first_card, "the first card stays");
    for card_id in entry_card_ids(&db, &entry.id) {
        let card = cards::get_card(&db, &card_id).unwrap().unwrap();
        assert_eq!(
            card.content,
            card_content("question", "answer"),
            "every card shows the edit"
        );
        assert_eq!(
            card.updated_at, edited.updated_at,
            "a card's update time is its entry's"
        );
    }
}

#[test]
fn an_edit_never_deletes_cards() {
    let Setup {
        db,
        deck_id,
        template_id,
    } = setup(true);
    let entry = entries::add_entry(
        &db,
        insert_data(&deck_id, &template_id, card_content("question", "answer")),
    )
    .expect("entry should be created");

    update(&db, &entry.id, card_content("question", "")).expect("edit should succeed");

    assert_eq!(card_layouts(&db, &entry.id), [FIRST_LAYOUT_ID, SECOND_LAYOUT_ID]);
}

#[test]
fn an_edit_that_would_make_no_card_is_rejected() {
    let Setup {
        db,
        deck_id,
        template_id,
    } = setup(false);
    let entry_id = add_entry(&db, &deck_id, &template_id, "question");

    let result = update(&db, &entry_id, card_content(" ", "answer"));

    assert_eq!(
        result.unwrap_err().code,
        error_codes::VALIDATION_ENTRIES_CONTENT_NO_CARDS
    );
    let stored = entries::get_entry(&db, &entry_id).unwrap().unwrap();
    assert_eq!(stored.content, card_content("question", "answer"));
}

// Twin of the web `keeps the update time when a save changes nothing` entry case.
#[test]
fn an_edit_with_unchanged_content_keeps_the_update_time() {
    let Setup {
        db,
        deck_id,
        template_id,
    } = setup(false);
    let entry_id = add_entry(&db, &deck_id, &template_id, "question");
    let before = entries::get_entry(&db, &entry_id).unwrap().unwrap();

    let updated = update(&db, &entry_id, before.content.clone()).expect("update should succeed");

    assert_eq!(
        updated, before,
        "a save with nothing changed leaves the entry, update time included"
    );
}

#[test]
fn update_entry_rejects_a_missing_entry_or_template() {
    type Arrange = fn(&Setup) -> String;
    let cases: [(&str, Arrange, &str); 2] = [
        (
            "missing entry",
            |_| MISSING_ID.to_string(),
            error_codes::NOT_FOUND_ENTRIES_UPDATE_ENTRY,
        ),
        (
            "template gone",
            |setup| {
                let entry_id = add_entry(&setup.db, &setup.deck_id, &setup.template_id, "question");
                // WHY: the template foreign key blocks this delete; only a corrupt or synced row reaches it.
                setup
                    .db
                    .with_conn(|conn| {
                        conn.execute_batch("PRAGMA foreign_keys = OFF")?;
                        conn.execute("DELETE FROM templates WHERE id = ?1", [&setup.template_id])?;
                        conn.execute_batch("PRAGMA foreign_keys = ON")?;
                        Ok(())
                    })
                    .expect("template should be removed");
                entry_id
            },
            error_codes::NOT_FOUND_ENTRIES_UPDATE_TEMPLATE,
        ),
    ];

    for (name, arrange, code) in cases {
        let setup = setup(false);
        let id = arrange(&setup);

        let result = update(&setup.db, &id, card_content("question", "answer"));

        assert_eq!(result.unwrap_err().code, code, "{name}");
    }
}

#[test]
fn add_entry_rejects_a_missing_deck_or_template() {
    let Setup {
        db,
        deck_id,
        template_id,
    } = setup(false);

    let missing_deck = entries::add_entry(&db, insert_data(MISSING_ID, &template_id, card_content("q", "a")));
    let missing_template = entries::add_entry(&db, insert_data(&deck_id, MISSING_ID, card_content("q", "a")));

    assert_eq!(missing_deck.unwrap_err().code, error_codes::NOT_FOUND_ENTRIES_ADD_DECK);
    assert_eq!(
        missing_template.unwrap_err().code,
        error_codes::NOT_FOUND_ENTRIES_ADD_TEMPLATE
    );
}

#[test]
fn add_entries_reports_each_item_and_keeps_the_ones_that_succeed() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_a = add_template(&db, "Basic");
    let template_b = add_reverse_template(&db, "Reverse");
    let deck_a = add_deck(&db, &algorithm_id, &template_a, "Deck A");
    let deck_b = add_deck(&db, &algorithm_id, &template_b, "Deck B");

    let results = entries::add_entries(
        &db,
        vec![
            insert_data(&deck_a, &template_a, card_content("first", "answer")),
            insert_data(MISSING_ID, &template_a, card_content("second", "answer")),
            insert_data(&deck_a, MISSING_ID, card_content("third", "answer")),
            insert_data(&deck_a, &template_a, card_content("", "answer")),
            insert_data(&deck_b, &template_b, card_content("fifth", "answer")),
        ],
    )
    .expect("batch add should return per-item results");

    let codes: Vec<Option<&str>> = results
        .iter()
        .map(|result| result.error.as_ref().map(|error| error.code.as_str()))
        .collect();
    assert_eq!(
        codes,
        [
            None,
            Some(error_codes::NOT_FOUND_ENTRIES_ADD_DECK),
            Some(error_codes::NOT_FOUND_ENTRIES_ADD_TEMPLATE),
            Some(error_codes::VALIDATION_ENTRIES_CONTENT_FIELD_EMPTY),
            None,
        ]
    );
    assert_eq!(cards::get_cards(&db, &deck_a, false).unwrap().len(), 1);
    assert_eq!(
        cards::get_cards(&db, &deck_b, false).unwrap().len(),
        2,
        "the reverse entry makes two cards"
    );
    assert!(entries::add_entries(&db, Vec::new()).unwrap().is_empty());
}

#[test]
fn entry_writes_store_only_the_template_fields() {
    type Write = fn(&Database, &str, &str, CardContent) -> String;
    let cases: [(&str, Write); 3] = [
        ("add", |db, deck_id, template_id, content| {
            entries::add_entry(db, insert_data(deck_id, template_id, content))
                .expect("add should succeed")
                .id
        }),
        ("batch add", |db, deck_id, template_id, content| {
            let results = entries::add_entries(db, vec![insert_data(deck_id, template_id, content)])
                .expect("batch add should succeed");
            assert!(results[0].error.is_none(), "batch item should succeed");
            let cards = cards::get_cards(db, deck_id, false).unwrap();
            cards[0].entry_id.clone()
        }),
        ("update", |db, deck_id, template_id, content| {
            let id = add_entry(db, deck_id, template_id, "other");
            update(db, &id, content).expect("update should succeed");
            id
        }),
    ];

    for (name, write) in cases {
        let Setup {
            db,
            deck_id,
            template_id,
        } = setup(false);
        let mut content = card_content("question", "answer");
        content.insert(
            MISSING_ID.to_string(),
            CardContentField {
                text: "stray".to_string(),
            },
        );

        let id = write(&db, &deck_id, &template_id, content);

        let stored = entries::get_entry(&db, &id).unwrap().unwrap();
        assert_eq!(stored.content, card_content("question", "answer"), "{name}");
    }
}

#[test]
fn delete_entries_removes_their_cards_and_reviews_only() {
    let Setup {
        db,
        deck_id,
        template_id,
    } = setup(true);
    let add = |front: &str| {
        entries::add_entry(&db, insert_data(&deck_id, &template_id, card_content(front, "answer")))
            .expect("entry should be created")
            .id
    };
    let (first, second, third) = (add("first"), add("second"), add("third"));
    for entry_id in [&first, &second, &third] {
        for card_id in entry_card_ids(&db, entry_id) {
            insert_review_row(&db, &card_id, 2, 0, 1_800_000_000_000);
        }
    }
    let first_cards = entry_card_ids(&db, &first);

    entries::delete_entries(
        &db,
        DeleteEntriesData {
            ids: vec![first.clone(), third.clone(), MISSING_ID.to_string()],
        },
    )
    .expect("delete should succeed");

    for id in [&first, &third] {
        assert!(entries::get_entry(&db, id).unwrap().is_none(), "a deleted entry goes");
        assert!(entry_card_ids(&db, id).is_empty(), "its cards go");
    }
    for card_id in &first_cards {
        let left = reviews::get_reviews(
            &db,
            GetReviewsData {
                card_id: card_id.clone(),
            },
        )
        .unwrap();
        assert!(left.is_empty(), "a deleted card's reviews go");
    }
    let remaining = cards::get_cards(&db, &deck_id, false).unwrap();
    assert_eq!(remaining.len(), 2, "the kept entry keeps both cards");
    assert!(remaining.iter().all(|card| card.entry_id == second));

    entries::delete_entries(&db, DeleteEntriesData { ids: vec![] }).expect("an empty delete is a no-op");
    assert_eq!(cards::get_cards(&db, &deck_id, false).unwrap().len(), 2);
}

#[test]
fn get_cards_lists_each_entry_s_cards_together_oldest_entry_first() {
    let Setup {
        db,
        deck_id,
        template_id,
    } = setup(true);
    let first = entries::add_entry(&db, insert_data(&deck_id, &template_id, card_content("first", "")))
        .unwrap()
        .id;
    let second = entries::add_entry(&db, insert_data(&deck_id, &template_id, card_content("second", "back")))
        .unwrap()
        .id;
    update(&db, &first, card_content("first", "back")).expect("edit should succeed");

    let order: Vec<(String, String)> = cards::get_cards(&db, &deck_id, false)
        .unwrap()
        .into_iter()
        .map(|card| (card.entry_id, card.layout_id))
        .collect();

    assert_eq!(
        order,
        [
            (first.clone(), FIRST_LAYOUT_ID.to_string()),
            (first, SECOND_LAYOUT_ID.to_string()),
            (second.clone(), FIRST_LAYOUT_ID.to_string()),
            (second, SECOND_LAYOUT_ID.to_string()),
        ]
    );
}
