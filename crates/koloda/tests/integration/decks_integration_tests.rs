use koloda::app::db::Database;
use koloda::app::error::error_codes;
use koloda::domain::cards::Card;
use koloda::domain::decks::{Deck, DeleteDeckData, InsertDeckData, UpdateDeckData, UpdateDeckValues};
use koloda::domain::optimizer::replay_card_memories;
use koloda::domain::reviews::GetReviewsData;
use koloda::repo::optimizer::get_optimization_input;
use koloda::repo::{cards, decks, reviews};

use crate::common::fixtures::{
    add_algorithm, add_algorithm_with_weights, add_card, add_deck, add_graded_card, add_template, insert_review_row,
    FOUND_WEIGHTS,
};
use crate::common::test_db;

#[test]
fn update_deck_round_trips_every_field() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let other_algorithm_id = add_algorithm(&db, "Other FSRS");
    let other_template_id = add_template(&db, "Other");
    let deck = decks::add_deck(
        &db,
        InsertDeckData {
            title: "Deck".to_string(),
            algorithm_id,
            template_id,
            parent_id: None,
        },
    )
    .expect("deck should be created");

    decks::update_deck(
        &db,
        UpdateDeckData {
            id: deck.id.clone(),
            values: UpdateDeckValues {
                title: "Renamed".to_string(),
                algorithm_id: other_algorithm_id.clone(),
                template_id: other_template_id.clone(),
                notes: Some("Deck notes".to_string()),
                description: Some("By the author".to_string()),
                parent_id: None,
            },
        },
    )
    .expect("deck should be updated");
    let stored = decks::get_deck(&db, &deck.id)
        .expect("deck query should succeed")
        .expect("deck should exist");

    assert!(stored.updated_at.is_some(), "updated_at is stamped at update");
    assert_eq!(
        stored,
        Deck {
            id: deck.id.clone(),
            title: "Renamed".to_string(),
            algorithm_id: other_algorithm_id,
            template_id: other_template_id,
            notes: Some("Deck notes".to_string()),
            description: Some("By the author".to_string()),
            parent_id: None,
            created_at: deck.created_at,
            updated_at: stored.updated_at,
        }
    );
}

// Twin of the web `keeps the update time when a save changes nothing` deck case.
#[test]
fn update_deck_with_unchanged_values_keeps_the_update_time() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");
    let deck = decks::get_deck(&db, &deck_id)
        .expect("deck query should succeed")
        .expect("deck should exist");

    let updated = decks::update_deck(
        &db,
        UpdateDeckData {
            id: deck_id,
            values: UpdateDeckValues {
                title: deck.title.clone(),
                algorithm_id,
                template_id,
                notes: deck.notes.clone(),
                description: deck.description.clone(),
                parent_id: None,
            },
        },
    )
    .expect("update should succeed");

    assert_eq!(
        updated, deck,
        "a save with nothing changed leaves the deck, update time included"
    );
}

// Twin of the web `stores deck titles without leading or trailing whitespace` case.
#[test]
fn add_and_update_store_deck_titles_trimmed() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck = decks::add_deck(
        &db,
        InsertDeckData {
            title: "  Padded deck  ".to_string(),
            algorithm_id: algorithm_id.clone(),
            template_id: template_id.clone(),
            parent_id: None,
        },
    )
    .expect("deck should be created");
    let added = decks::get_deck(&db, &deck.id)
        .expect("deck query should succeed")
        .expect("deck should exist");
    assert_eq!(added.title, "Padded deck");

    decks::update_deck(
        &db,
        UpdateDeckData {
            id: deck.id.clone(),
            values: UpdateDeckValues {
                title: "  Renamed deck  ".to_string(),
                algorithm_id,
                template_id,
                notes: None,
                description: None,
                parent_id: None,
            },
        },
    )
    .expect("deck should be updated");
    let updated = decks::get_deck(&db, &deck.id)
        .expect("deck query should succeed")
        .expect("deck should exist");
    assert_eq!(updated.title, "Renamed deck");
}

#[test]
fn add_deck_rejects_missing_algorithm() {
    let db = test_db();
    let template_id = add_template(&db, "Basic");

    let err = decks::add_deck(
        &db,
        InsertDeckData {
            title: "Deck".to_string(),
            algorithm_id: "01900000-0000-7000-8000-0000000f423f".to_string(),
            template_id: template_id.clone(),
            parent_id: None,
        },
    )
    .expect_err("missing algorithm should fail");

    assert_eq!(err.code, error_codes::NOT_FOUND_DECKS_ADD_ALGORITHM);
}

#[test]
fn add_deck_rejects_missing_template() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");

    let err = decks::add_deck(
        &db,
        InsertDeckData {
            title: "Deck".to_string(),
            algorithm_id: algorithm_id.clone(),
            template_id: "01900000-0000-7000-8000-0000000f423f".to_string(),
            parent_id: None,
        },
    )
    .expect_err("missing template should fail");

    assert_eq!(err.code, error_codes::NOT_FOUND_DECKS_ADD_TEMPLATE);
}

#[test]
fn update_deck_rejects_missing_deck() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");

    let err = decks::update_deck(
        &db,
        UpdateDeckData {
            id: "01900000-0000-7000-8000-0000000f423f".to_string(),
            values: UpdateDeckValues {
                title: "Renamed".to_string(),
                algorithm_id: algorithm_id.clone(),
                template_id: template_id.clone(),
                notes: None,
                description: None,
                parent_id: None,
            },
        },
    )
    .expect_err("missing deck should fail");

    assert_eq!(err.code, error_codes::NOT_FOUND_DECKS_UPDATE_DECK);
}

#[test]
fn update_deck_rejects_missing_algorithm_and_template() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");

    let missing_algorithm = decks::update_deck(
        &db,
        UpdateDeckData {
            id: deck_id.clone(),
            values: UpdateDeckValues {
                title: "Renamed".to_string(),
                algorithm_id: "01900000-0000-7000-8000-0000000f423f".to_string(),
                template_id: template_id.clone(),
                notes: None,
                description: None,
                parent_id: None,
            },
        },
    )
    .expect_err("missing algorithm should fail");
    assert_eq!(missing_algorithm.code, error_codes::NOT_FOUND_DECKS_UPDATE_ALGORITHM);

    let missing_template = decks::update_deck(
        &db,
        UpdateDeckData {
            id: deck_id.clone(),
            values: UpdateDeckValues {
                title: "Renamed".to_string(),
                algorithm_id: algorithm_id.clone(),
                template_id: "01900000-0000-7000-8000-0000000f423f".to_string(),
                notes: None,
                description: None,
                parent_id: None,
            },
        },
    )
    .expect_err("missing template should fail");
    assert_eq!(missing_template.code, error_codes::NOT_FOUND_DECKS_UPDATE_TEMPLATE);

    let still = decks::get_deck(&db, &deck_id)
        .expect("deck query should succeed")
        .expect("deck should remain unchanged");
    assert_eq!(still.title, "Deck");
    assert_eq!(still.algorithm_id, algorithm_id);
    assert_eq!(still.template_id, template_id);
}

#[test]
fn delete_deck_removes_deck_and_cascades_cards_and_reviews() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");
    let other_deck_id = add_deck(&db, &algorithm_id, &template_id, "Other deck");
    let card_id = add_card(&db, &deck_id, &template_id, "question");
    let other_card_id = add_card(&db, &other_deck_id, &template_id, "untouched");

    insert_review_row(&db, &card_id, 2, 0, 1_800_000_000_000);

    decks::delete_deck(&db, DeleteDeckData { id: deck_id.clone() }).expect("delete should succeed");

    let deleted_deck = decks::get_deck(&db, &deck_id).expect("deck lookup should succeed");
    assert!(deleted_deck.is_none(), "deleted deck should no longer exist");

    let remaining_cards = cards::get_cards(&db, &deck_id, false).expect("cards query should succeed");
    assert!(
        remaining_cards.is_empty(),
        "deleting a deck should cascade to its cards"
    );

    let saved_reviews = reviews::get_reviews(
        &db,
        GetReviewsData {
            card_id: card_id.clone(),
        },
    )
    .expect("reviews query should succeed");
    assert!(
        saved_reviews.is_empty(),
        "deleting a deck should cascade to its cards' reviews"
    );

    let untouched_deck = decks::get_deck(&db, &other_deck_id)
        .expect("deck query should succeed")
        .expect("other decks should be unaffected");
    assert_eq!(untouched_deck.title, "Other deck");

    let untouched_cards = cards::get_cards(&db, &other_deck_id, false).expect("cards query should succeed");
    assert_eq!(
        untouched_cards.iter().map(|card| card.id.as_str()).collect::<Vec<_>>(),
        vec![other_card_id.as_str()],
        "other decks should keep their cards"
    );
}

const GRADED_AT: [i64; 3] = [
    1_767_261_600_000,
    1_767_261_600_000 + 3 * 86_400_000,
    1_767_261_600_000 + 10 * 86_400_000,
];

fn card(db: &Database, id: &str) -> Card {
    cards::get_card(db, id).expect("card reads").expect("card exists")
}

fn deck_values(db: &Database, id: &str) -> UpdateDeckValues {
    let deck = decks::get_deck(db, id).expect("deck reads").expect("deck exists");
    UpdateDeckValues {
        title: deck.title,
        algorithm_id: deck.algorithm_id,
        template_id: deck.template_id,
        notes: deck.notes,
        description: deck.description,
        parent_id: None,
    }
}

#[test]
fn moving_a_deck_to_another_algorithm_replays_its_own_cards_with_the_new_weights() {
    let db = test_db();
    let algorithm = add_algorithm(&db, "FSRS");
    let found = add_algorithm_with_weights(&db, "Found", FOUND_WEIGHTS);
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let subdeck = decks::add_deck(
        &db,
        InsertDeckData {
            title: "Verbs".to_string(),
            algorithm_id: algorithm.clone(),
            template_id: template.clone(),
            parent_id: Some(deck.clone()),
        },
    )
    .unwrap()
    .id;
    let graded = add_graded_card(&db, &deck, &template, &GRADED_AT, true);
    let partial = add_graded_card(&db, &deck, &template, &GRADED_AT, false);
    let below = add_graded_card(&db, &subdeck, &template, &GRADED_AT, true);
    let before = [&graded, &partial, &below].map(|id| card(&db, id));

    let values = UpdateDeckValues {
        algorithm_id: found.clone(),
        ..deck_values(&db, &deck)
    };
    decks::update_deck(&db, UpdateDeckData { id: deck, values }).unwrap();

    let history = get_optimization_input(&db, &found).unwrap().reviews;
    let replayed = replay_card_memories(FOUND_WEIGHTS, &history).unwrap()[&graded];
    let [graded_before, partial_before, below_before] = before;
    let expected = Card {
        stability: replayed.stability,
        stability_fast: replayed.stability_fast,
        difficulty: replayed.difficulty,
        ..graded_before.clone()
    };
    assert_ne!(expected, graded_before, "the replay moves the stored memory");
    assert_eq!(
        card(&db, &graded),
        expected,
        "only the memory changes; the schedule and update time stay"
    );
    assert_eq!(
        card(&db, &partial),
        partial_before,
        "an incomplete history keeps its memory"
    );
    assert_eq!(
        card(&db, &below),
        below_before,
        "a subdeck keeps its own algorithm, so its cards keep their memory"
    );
}

#[test]
fn saving_a_deck_without_changing_its_algorithm_keeps_card_memory() {
    type Edit = fn(&mut UpdateDeckValues, &str, &str);
    let cases: [(&str, Edit); 4] = [
        ("title", |values, _, _| values.title = "Spanish verbs".to_string()),
        ("notes", |values, _, _| values.notes = Some("irregular".to_string())),
        ("template", |values, _, template| {
            values.template_id = template.to_string()
        }),
        ("parent", |values, parent, _| {
            values.parent_id = Some(Some(parent.to_string()))
        }),
    ];

    for (case, edit) in cases {
        let db = test_db();
        let algorithm = add_algorithm(&db, "FSRS");
        let template = add_template(&db, "Basic");
        let other_template = add_template(&db, "Other");
        let deck = add_deck(&db, &algorithm, &template, "Spanish");
        let parent = add_deck(&db, &algorithm, &template, "Languages");
        let graded = add_graded_card(&db, &deck, &template, &GRADED_AT, true);
        let graded_before = card(&db, &graded);
        let mut values = deck_values(&db, &deck);
        edit(&mut values, &parent, &other_template);

        decks::update_deck(&db, UpdateDeckData { id: deck, values }).expect(case);

        assert_eq!(card(&db, &graded), graded_before, "{case}");
    }
}
