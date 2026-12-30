use koloda::app::db::Database;
use koloda::app::error::error_codes;
use koloda::domain::algorithms::{
    Algorithm, CloneAlgorithmData, DeleteAlgorithmData, InsertAlgorithmData, UpdateAlgorithmData, UpdateAlgorithmValues,
};
use koloda::domain::algorithms_fsrs::AlgorithmFSRS;
use koloda::domain::cards::Card;
use koloda::domain::decks::{UpdateDeckData, UpdateDeckValues};
use koloda::domain::optimizer::{replay_card_memories, ApplyAlgorithmOptimizationData, ReviewRecord};
use koloda::domain::reschedule::{RescheduleCard, Rescheduler};
use koloda::domain::settings::SettingsName;
use koloda::repo::optimizer::get_optimization_input;
use koloda::repo::{algorithms, cards, decks};

use crate::common::fixtures::{
    add_algorithm, add_algorithm_with_weights, add_deck, add_graded_card, add_template, FOUND_WEIGHTS,
};
use crate::common::{fsrs_algorithm_content, invalid_learning_rows, learning_settings, store_learning_row, test_db};

#[test]
fn update_algorithm_round_trips_every_field() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let original = algorithms::get_algorithm(&db, &algorithm_id)
        .expect("algorithm query should succeed")
        .expect("algorithm should exist");
    let content = AlgorithmFSRS {
        retention: 85.0,
        is_fuzz_enabled: false,
        maximum_interval: 1000,
        ..fsrs_algorithm_content()
    };

    algorithms::update_algorithm(
        &db,
        UpdateAlgorithmData {
            id: algorithm_id.clone(),
            values: UpdateAlgorithmValues {
                title: "Renamed".to_string(),
                content: content.clone(),
                notes: Some("Algorithm notes".to_string()),
            },
        },
    )
    .expect("algorithm should be updated");
    let stored = algorithms::get_algorithm(&db, &algorithm_id)
        .expect("algorithm query should succeed")
        .expect("algorithm should exist");

    assert!(stored.updated_at.is_some(), "updated_at is stamped at update");
    assert_eq!(
        stored,
        Algorithm {
            id: algorithm_id,
            title: "Renamed".to_string(),
            content,
            notes: Some("Algorithm notes".to_string()),
            created_at: original.created_at,
            updated_at: stored.updated_at,
        }
    );
}

// Twin of the web `keeps the update time when a save changes nothing` algorithm case.
#[test]
fn update_algorithm_with_unchanged_values_keeps_the_update_time() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let algorithm = algorithms::get_algorithm(&db, &algorithm_id)
        .expect("algorithm query should succeed")
        .expect("algorithm should exist");

    let updated = algorithms::update_algorithm(
        &db,
        UpdateAlgorithmData {
            id: algorithm_id,
            values: UpdateAlgorithmValues {
                title: algorithm.title.clone(),
                content: algorithm.content.clone(),
                notes: algorithm.notes.clone(),
            },
        },
    )
    .expect("update should succeed");

    assert_eq!(
        updated, algorithm,
        "a save with nothing changed leaves the algorithm, update time included"
    );
}

#[test]
fn update_algorithm_fails_with_not_found_when_algorithm_is_missing() {
    let db = test_db();

    let err = algorithms::update_algorithm(
        &db,
        UpdateAlgorithmData {
            id: "01900000-0000-7000-8000-0000000f423f".to_string(),
            values: UpdateAlgorithmValues {
                title: "Renamed FSRS".to_string(),
                content: fsrs_algorithm_content(),
                notes: None,
            },
        },
    )
    .expect_err("updating a missing algorithm should fail");

    assert_eq!(err.code, error_codes::NOT_FOUND_ALGORITHMS_UPDATE_ALGORITHM);
}

#[test]
fn delete_algorithm_reassigns_decks_to_successor() {
    let db = test_db();
    let old_algorithm_id = add_algorithm(&db, "Old FSRS");
    let successor_algorithm_id = add_algorithm(&db, "New FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &old_algorithm_id, &template_id, "Deck");

    algorithms::delete_algorithm(
        &db,
        DeleteAlgorithmData {
            id: old_algorithm_id.clone(),
            successor_id: Some(successor_algorithm_id.clone()),
        },
    )
    .expect("algorithm delete with successor should succeed");

    let deck = koloda::repo::decks::get_deck(&db, &deck_id)
        .expect("deck query should succeed")
        .expect("deck should exist");
    assert_eq!(deck.algorithm_id, successor_algorithm_id);

    let deleted_algorithm = algorithms::get_algorithm(&db, &old_algorithm_id).expect("query should succeed");
    assert!(deleted_algorithm.is_none());
}

#[test]
fn delete_algorithm_fails_without_successor_when_decks_exist() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let _other_algorithm_id = add_algorithm(&db, "Other FSRS");
    let template_id = add_template(&db, "Basic");
    let _ = add_deck(&db, &algorithm_id, &template_id, "Deck");

    let err = algorithms::delete_algorithm(
        &db,
        DeleteAlgorithmData {
            id: algorithm_id.clone(),
            successor_id: None,
        },
    )
    .expect_err("deleting algorithm used by decks without successor should fail");

    assert_eq!(err.code, error_codes::NOT_FOUND_ALGORITHMS_DELETE_SUCCESSOR);
}

#[test]
fn delete_algorithm_fails_when_successor_does_not_exist() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let _other_algorithm_id = add_algorithm(&db, "Other FSRS");
    let template_id = add_template(&db, "Basic");
    let _ = add_deck(&db, &algorithm_id, &template_id, "Deck");

    let err = algorithms::delete_algorithm(
        &db,
        DeleteAlgorithmData {
            id: algorithm_id.clone(),
            successor_id: Some("01900000-0000-7000-8000-0000000f423f".to_string()),
        },
    )
    .expect_err("deleting algorithm with non-existent successor should fail");

    assert_eq!(err.code, error_codes::NOT_FOUND_ALGORITHMS_DELETE_SUCCESSOR);
}

#[test]
fn delete_algorithm_fails_when_successor_is_itself() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let _other_algorithm_id = add_algorithm(&db, "Other FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");

    let err = algorithms::delete_algorithm(
        &db,
        DeleteAlgorithmData {
            id: algorithm_id.clone(),
            successor_id: Some(algorithm_id.clone()),
        },
    )
    .expect_err("deleting algorithm with itself as successor should fail");

    assert_eq!(err.code, error_codes::NOT_FOUND_ALGORITHMS_DELETE_SUCCESSOR);

    let deck = koloda::repo::decks::get_deck(&db, &deck_id)
        .expect("deck query should succeed")
        .expect("deck should exist");
    assert_eq!(
        deck.algorithm_id, algorithm_id,
        "deck algorithm should remain unchanged"
    );

    let algorithm = algorithms::get_algorithm(&db, &algorithm_id).expect("query should succeed");
    assert!(algorithm.is_some(), "source algorithm should remain");
}

#[test]
fn delete_algorithm_fails_while_it_is_the_learning_default() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "Default FSRS");
    let _other_algorithm_id = add_algorithm(&db, "Other FSRS");
    let template_id = add_template(&db, "Basic");

    let mut learning = learning_settings(100, 20, 30, 50);
    learning["defaults"]["algorithm"] = algorithm_id.clone().into();
    learning["defaults"]["template"] = template_id.into();
    koloda::repo::settings::set_settings(&db, SettingsName::Learning, learning)
        .expect("learning settings should be set");

    let err = algorithms::delete_algorithm(
        &db,
        DeleteAlgorithmData {
            id: algorithm_id.clone(),
            successor_id: None,
        },
    )
    .expect_err("deleting the learning-default algorithm should fail");

    assert_eq!(err.code, error_codes::VALIDATION_ALGORITHMS_DELETE_DEFAULT);
    assert!(
        algorithms::get_algorithm(&db, &algorithm_id)
            .expect("query should succeed")
            .is_some(),
        "default algorithm should remain"
    );
}

#[test]
fn delete_algorithm_fails_closed_when_learning_settings_are_invalid() {
    // A present-but-invalid row must not read as "absent"
    // (`learning_defaults` skips only while learning settings are absent, pre-seed).
    for (case, row) in invalid_learning_rows() {
        let db = test_db();
        let algorithm_id = add_algorithm(&db, "Old FSRS");
        let _other_algorithm_id = add_algorithm(&db, "Other FSRS");
        store_learning_row(&db, &row);

        let err = algorithms::delete_algorithm(
            &db,
            DeleteAlgorithmData {
                id: algorithm_id.clone(),
                successor_id: None,
            },
        )
        .expect_err(case);

        assert_eq!(err.code, error_codes::DB_GET, "{case}");
        assert!(
            algorithms::get_algorithm(&db, &algorithm_id)
                .expect("query should succeed")
                .is_some(),
            "algorithm should remain after the failed delete when the learning row {case}"
        );
    }
}

#[test]
fn delete_algorithm_fails_when_it_is_the_only_algorithm_left() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");

    let err = algorithms::delete_algorithm(
        &db,
        DeleteAlgorithmData {
            id: algorithm_id,
            successor_id: None,
        },
    )
    .expect_err("deleting the only algorithm should fail");

    assert_eq!(err.code, error_codes::VALIDATION_ALGORITHMS_DELETE_LAST);
}

#[test]
fn delete_algorithm_succeeds_after_the_default_moves_elsewhere() {
    let db = test_db();
    let former_default_id = add_algorithm(&db, "Old FSRS");
    let new_default_id = add_algorithm(&db, "New FSRS");
    let template_id = add_template(&db, "Basic");

    let mut learning = learning_settings(100, 20, 30, 50);
    learning["defaults"]["algorithm"] = new_default_id.into();
    learning["defaults"]["template"] = template_id.into();
    koloda::repo::settings::set_settings(&db, SettingsName::Learning, learning)
        .expect("learning settings should be set");

    algorithms::delete_algorithm(
        &db,
        DeleteAlgorithmData {
            id: former_default_id.clone(),
            successor_id: None,
        },
    )
    .expect("a former default should be deletable once the default moves elsewhere");

    assert!(
        algorithms::get_algorithm(&db, &former_default_id)
            .expect("query should succeed")
            .is_none(),
        "former default algorithm should be deleted"
    );
}

#[test]
fn delete_algorithm_invalid_successor_does_not_mutate_decks_or_delete_algorithm() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");

    let result = algorithms::delete_algorithm(
        &db,
        DeleteAlgorithmData {
            id: algorithm_id.clone(),
            successor_id: Some("01900000-0000-7000-8000-0000000f423f".to_string()),
        },
    );
    assert!(result.is_err(), "delete should fail with invalid successor");

    let deck = koloda::repo::decks::get_deck(&db, &deck_id)
        .expect("deck query should succeed")
        .expect("deck should exist");
    assert_eq!(
        deck.algorithm_id, algorithm_id,
        "deck algorithm should remain unchanged"
    );

    let algorithm = algorithms::get_algorithm(&db, &algorithm_id).expect("query should succeed");
    assert!(algorithm.is_some(), "source algorithm should remain");
}

struct Revision {
    content: AlgorithmFSRS,
    actor: String,
    created_at: i64,
}

fn revisions(db: &Database, algorithm_id: &str) -> Vec<Revision> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT content, actor, created_at FROM algorithm_revisions WHERE algorithm_id = ?1 ORDER BY created_at, id",
        )?;
        let rows = stmt
            .query_map(rusqlite::params![algorithm_id], |row| {
                let content: String = row.get(0)?;
                Ok(Revision {
                    content: serde_json::from_str(&content).expect("revision content should be FSRS JSON"),
                    actor: row.get(1)?,
                    created_at: row.get(2)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
    .expect("revisions query should succeed")
}

fn update_values(title: &str, content: AlgorithmFSRS, notes: Option<&str>) -> UpdateAlgorithmValues {
    UpdateAlgorithmValues {
        title: title.to_string(),
        content,
        notes: notes.map(str::to_string),
    }
}

#[test]
fn add_algorithm_records_starting_parameters() {
    let db = test_db();
    let content = AlgorithmFSRS {
        retention: 85.0,
        ..fsrs_algorithm_content()
    };

    let algorithm = algorithms::add_algorithm(
        &db,
        InsertAlgorithmData {
            title: "Added".to_string(),
            content: content.clone(),
        },
    )
    .expect("algorithm should be created");

    let revisions = revisions(&db, &algorithm.id);
    assert_eq!(revisions.len(), 1);
    assert_eq!(revisions[0].content, content);
    // Actor JSON is a wire contract shared with TS.
    assert_eq!(revisions[0].actor, r#"{"kind":"user"}"#);
    assert_eq!(revisions[0].created_at, algorithm.created_at);
}

#[test]
fn clone_algorithm_starts_its_own_history_and_leaves_the_source_alone() {
    let db = test_db();
    let source_id = add_algorithm(&db, "Source");
    algorithms::update_algorithm(
        &db,
        UpdateAlgorithmData {
            id: source_id.clone(),
            values: update_values("Source", fsrs_algorithm_content(), Some("Source notes")),
        },
    )
    .expect("the source's notes should save");

    let cloned = algorithms::clone_algorithm(
        &db,
        CloneAlgorithmData {
            title: "Clone".to_string(),
            source_id: source_id.clone(),
        },
    )
    .expect("clone should succeed");

    let cloned_revisions = revisions(&db, &cloned.id);
    assert_eq!(cloned_revisions.len(), 1);
    assert_eq!(cloned_revisions[0].content, fsrs_algorithm_content());
    assert_eq!(revisions(&db, &source_id).len(), 1);
    assert_eq!(cloned.notes, None, "notes stay with the source");
}

#[test]
fn update_algorithm_appends_a_revision_when_parameters_change() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let content = AlgorithmFSRS {
        retention: 92.0,
        ..fsrs_algorithm_content()
    };

    let updated = algorithms::update_algorithm(
        &db,
        UpdateAlgorithmData {
            id: algorithm_id.clone(),
            values: update_values("FSRS", content.clone(), None),
        },
    )
    .expect("update should succeed");

    let revisions = revisions(&db, &algorithm_id);
    assert_eq!(revisions.len(), 2);
    assert_eq!(revisions[1].content, content);
    assert_eq!(revisions[1].actor, r#"{"kind":"user"}"#);
    assert_eq!(Some(revisions[1].created_at), updated.updated_at);
}

#[test]
fn update_algorithm_records_nothing_when_parameters_do_not_change() {
    let cases = [
        ("title only", update_values("Renamed", fsrs_algorithm_content(), None)),
        (
            "notes only",
            update_values("FSRS", fsrs_algorithm_content(), Some("Vocabulary")),
        ),
        ("nothing", update_values("FSRS", fsrs_algorithm_content(), None)),
    ];

    for (name, values) in cases {
        let db = test_db();
        let algorithm_id = add_algorithm(&db, "FSRS");

        algorithms::update_algorithm(
            &db,
            UpdateAlgorithmData {
                id: algorithm_id.clone(),
                values,
            },
        )
        .expect("update should succeed");

        assert_eq!(
            revisions(&db, &algorithm_id).len(),
            1,
            "a save changing {name} records nothing"
        );
    }
}

#[test]
fn update_algorithm_records_nothing_when_rejected() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let content = AlgorithmFSRS {
        retention: 50.0,
        ..fsrs_algorithm_content()
    };

    algorithms::update_algorithm(
        &db,
        UpdateAlgorithmData {
            id: algorithm_id.clone(),
            values: update_values("FSRS", content, None),
        },
    )
    .expect_err("an out-of-range retention should be rejected");

    assert_eq!(revisions(&db, &algorithm_id).len(), 1);
}

#[test]
fn delete_algorithm_keeps_history() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let _remaining_id = add_algorithm(&db, "Remaining");

    algorithms::delete_algorithm(
        &db,
        DeleteAlgorithmData {
            id: algorithm_id.clone(),
            successor_id: None,
        },
    )
    .expect("delete should succeed");

    assert_eq!(revisions(&db, &algorithm_id).len(), 1);
}

fn apply_data(id: &str) -> ApplyAlgorithmOptimizationData {
    ApplyAlgorithmOptimizationData {
        id: id.to_string(),
        based_on: fsrs_algorithm_content(),
        weights: FOUND_WEIGHTS.to_string(),
        reschedule: false,
    }
}

#[test]
fn applying_an_optimization_replaces_only_weights_as_an_optimizer_revision() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let expected = AlgorithmFSRS {
        weights: FOUND_WEIGHTS.to_string(),
        ..fsrs_algorithm_content()
    };

    let applied =
        algorithms::apply_algorithm_optimization(&db, apply_data(&algorithm_id)).expect("apply should succeed");

    assert_eq!(applied.title, "FSRS");
    assert_eq!(applied.content, expected);
    let revisions = revisions(&db, &algorithm_id);
    assert_eq!(revisions.len(), 2);
    assert_eq!(revisions[1].content, expected);
    // Actor JSON is a wire contract shared with TS.
    assert_eq!(revisions[1].actor, r#"{"kind":"optimizer"}"#);
    assert_eq!(Some(revisions[1].created_at), applied.updated_at);
}

const DAY_MS: i64 = 86_400_000;
const GRADED_AT: [i64; 3] = [
    1_767_261_600_000,
    1_767_261_600_000 + 3 * DAY_MS,
    1_767_261_600_000 + 10 * DAY_MS,
];

fn card(db: &Database, id: &str) -> Card {
    cards::get_card(db, id).expect("card reads").expect("card exists")
}

#[test]
fn applying_an_optimization_recomputes_only_the_memory_of_its_cards() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let other_algorithm = add_algorithm(&db, "Other");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm_id, &template, "Deck");
    let other_deck = add_deck(&db, &other_algorithm, &template, "Other");
    let graded = add_graded_card(&db, &deck, &template, &GRADED_AT, true);
    let partial = add_graded_card(&db, &deck, &template, &GRADED_AT, false);
    let elsewhere = add_graded_card(&db, &other_deck, &template, &GRADED_AT, true);
    let before = [&graded, &partial, &elsewhere].map(|id| card(&db, id));

    algorithms::apply_algorithm_optimization(&db, apply_data(&algorithm_id)).expect("apply should succeed");

    let history: Vec<ReviewRecord> = GRADED_AT
        .iter()
        .enumerate()
        .map(|(index, &reviewed_at)| ReviewRecord {
            id: index.to_string(),
            card_id: graded.clone(),
            rating: 3,
            state: if index == 0 { 0 } else { 2 },
            reviewed_at,
        })
        .collect();
    let replayed = replay_card_memories(FOUND_WEIGHTS, &history).unwrap()[&graded];
    let [graded_before, partial_before, elsewhere_before] = before;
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
        card(&db, &elsewhere),
        elsewhere_before,
        "another algorithm's card keeps its memory"
    );
}

#[test]
fn applying_an_optimization_is_refused_without_writing_anything() {
    type Change = fn(&mut ApplyAlgorithmOptimizationData);
    let cases: [(&str, Change, &str); 3] = [
        (
            "parameters changed after the run",
            |data| data.based_on.retention = 85.0,
            error_codes::ALGORITHMS_OPTIMIZER_STALE,
        ),
        (
            "weights the scheduler cannot take",
            |data| data.weights = "1, 2, 3".to_string(),
            error_codes::VALIDATION_ALGORITHM_FSRS_WEIGHTS,
        ),
        (
            "a missing algorithm",
            |data| data.id = "missing".to_string(),
            error_codes::NOT_FOUND_ALGORITHMS_OPTIMIZE_ALGORITHM,
        ),
    ];

    for (case, change, code) in cases {
        let db = test_db();
        let algorithm_id = add_algorithm(&db, "FSRS");
        let template = add_template(&db, "Basic");
        let deck = add_deck(&db, &algorithm_id, &template, "Deck");
        let graded = add_graded_card(&db, &deck, &template, &GRADED_AT, true);
        let graded_before = card(&db, &graded);
        let mut data = apply_data(&algorithm_id);
        change(&mut data);

        let error = algorithms::apply_algorithm_optimization(&db, data).expect_err(case);

        assert_eq!(error.code, code, "{case}");
        let stored = algorithms::get_algorithm(&db, &algorithm_id)
            .unwrap()
            .expect("algorithm stays");
        assert_eq!(stored.content, fsrs_algorithm_content(), "{case}");
        assert_eq!(revisions(&db, &algorithm_id).len(), 1, "{case}");
        assert_eq!(card(&db, &graded), graded_before, "{case}");
    }
}

#[test]
fn saving_new_weights_recomputes_only_the_memory_of_its_cards() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let other_algorithm = add_algorithm(&db, "Other");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm_id, &template, "Deck");
    let other_deck = add_deck(&db, &other_algorithm, &template, "Other");
    let graded = add_graded_card(&db, &deck, &template, &GRADED_AT, true);
    let partial = add_graded_card(&db, &deck, &template, &GRADED_AT, false);
    let elsewhere = add_graded_card(&db, &other_deck, &template, &GRADED_AT, true);
    let before = [&graded, &partial, &elsewhere].map(|id| card(&db, id));
    let content = AlgorithmFSRS {
        weights: FOUND_WEIGHTS.to_string(),
        ..fsrs_algorithm_content()
    };

    algorithms::update_algorithm(
        &db,
        UpdateAlgorithmData {
            id: algorithm_id.clone(),
            values: update_values("FSRS", content.clone(), None),
        },
    )
    .expect("update should succeed");

    let history = get_optimization_input(&db, &algorithm_id).unwrap().reviews;
    let replayed = replay_card_memories(FOUND_WEIGHTS, &history).unwrap()[&graded];
    let [graded_before, partial_before, elsewhere_before] = before;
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
        card(&db, &elsewhere),
        elsewhere_before,
        "another algorithm's card keeps its memory"
    );
    let revisions = revisions(&db, &algorithm_id);
    assert_eq!(revisions.last().unwrap().content, content);
    assert_eq!(revisions.last().unwrap().actor, r#"{"kind":"user"}"#);
}

#[test]
fn saving_anything_but_the_weights_keeps_card_memory() {
    type Edit = fn(&mut UpdateAlgorithmValues);
    let cases: [(&str, Edit); 4] = [
        ("retention", |values| values.content.retention = 85.0),
        ("maximum interval", |values| values.content.maximum_interval = 365),
        ("title", |values| values.title = "Gentle".to_string()),
        ("notes", |values| values.notes = Some("for vocabulary".to_string())),
    ];

    for (case, edit) in cases {
        let db = test_db();
        let algorithm_id = add_algorithm(&db, "FSRS");
        let template = add_template(&db, "Basic");
        let deck = add_deck(&db, &algorithm_id, &template, "Deck");
        let graded = add_graded_card(&db, &deck, &template, &GRADED_AT, true);
        let graded_before = card(&db, &graded);
        let mut values = update_values("FSRS", fsrs_algorithm_content(), None);
        edit(&mut values);

        algorithms::update_algorithm(
            &db,
            UpdateAlgorithmData {
                id: algorithm_id,
                values,
            },
        )
        .expect(case);

        assert_eq!(card(&db, &graded), graded_before, "{case}");
    }
}

/// The schedule the domain's rescheduler gives a stored card for `content`, which has fuzz off, read back as a card.
fn rescheduled(db: &Database, id: &str, content: &AlgorithmFSRS) -> Card {
    let stored = card(db, id);
    let schedule = Rescheduler::new(content).expect("weights parse").schedule(
        &RescheduleCard {
            id,
            reps: stored.reps,
            stability: stored.stability,
            stability_fast: stored.stability_fast,
            difficulty: stored.difficulty,
            last_reviewed_at: stored.last_reviewed_at.expect("a review card has a last review"),
        },
        // WHY: with fuzz off, the time of the reschedule does not change the due time; it counts from the last review.
        stored.last_reviewed_at.expect("a review card has a last review"),
    );
    Card {
        due_at: Some(schedule.due_at),
        scheduled_days: schedule.scheduled_days,
        ..stored
    }
}

fn set_state(db: &Database, id: &str, state: i32) {
    db.with_conn(|conn| {
        conn.execute(
            "UPDATE cards SET state = ?1 WHERE id = ?2",
            rusqlite::params![state, id],
        )?;
        Ok(())
    })
    .expect("state should update");
}

#[test]
fn applying_with_reschedule_sets_review_cards_due_times_from_their_new_memory() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let other_algorithm = add_algorithm(&db, "Other");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm_id, &template, "Deck");
    let other_deck = add_deck(&db, &other_algorithm, &template, "Other");
    let graded = add_graded_card(&db, &deck, &template, &GRADED_AT, true);
    let partial = add_graded_card(&db, &deck, &template, &GRADED_AT, false);
    let relearning = add_graded_card(&db, &deck, &template, &GRADED_AT, true);
    set_state(&db, &relearning, 3);
    let elsewhere = add_graded_card(&db, &other_deck, &template, &GRADED_AT, true);
    let elsewhere_before = card(&db, &elsewhere);
    let reviews_before = review_count(&db);
    let saved = AlgorithmFSRS {
        is_fuzz_enabled: false,
        ..fsrs_algorithm_content()
    };
    algorithms::update_algorithm(
        &db,
        UpdateAlgorithmData {
            id: algorithm_id.clone(),
            values: update_values("FSRS", saved.clone(), None),
        },
    )
    .expect("update should succeed");
    let data = ApplyAlgorithmOptimizationData {
        based_on: saved.clone(),
        reschedule: true,
        ..apply_data(&algorithm_id)
    };
    let content = AlgorithmFSRS {
        weights: FOUND_WEIGHTS.to_string(),
        ..saved
    };

    algorithms::apply_algorithm_optimization(&db, data).expect("apply should succeed");

    let graded_after = card(&db, &graded);
    assert_eq!(graded_after, rescheduled(&db, &graded, &content));
    assert_ne!(graded_after.due_at, Some(GRADED_AT[2] + DAY_MS), "the due time moves");
    assert_eq!(
        card(&db, &partial),
        rescheduled(&db, &partial, &content),
        "a card with an incomplete history is rescheduled from the memory it keeps"
    );
    let relearning_after = card(&db, &relearning);
    assert_eq!(
        (relearning_after.due_at, relearning_after.scheduled_days),
        (Some(GRADED_AT[2] + DAY_MS), 1.0),
        "a relearning card keeps its step"
    );
    assert_eq!(
        card(&db, &elsewhere),
        elsewhere_before,
        "another algorithm's card stays"
    );
    assert_eq!(review_count(&db), reviews_before, "a reschedule adds no review");
}

#[test]
fn rescheduling_an_algorithms_cards_uses_its_saved_retention_and_maximum_interval() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm_id, &template, "Deck");
    let graded = add_graded_card(&db, &deck, &template, &GRADED_AT, true);
    let new_card = add_graded_card(&db, &deck, &template, &GRADED_AT, true);
    set_state(&db, &new_card, 0);
    let new_before = card(&db, &new_card);
    let content = AlgorithmFSRS {
        retention: 80.0,
        maximum_interval: 2,
        is_fuzz_enabled: false,
        ..fsrs_algorithm_content()
    };
    algorithms::update_algorithm(
        &db,
        UpdateAlgorithmData {
            id: algorithm_id.clone(),
            values: update_values("FSRS", content.clone(), None),
        },
    )
    .expect("update should succeed");

    algorithms::reschedule_algorithm_cards(&db, &algorithm_id).expect("reschedule should succeed");

    let graded_after = card(&db, &graded);
    assert_eq!(graded_after, rescheduled(&db, &graded, &content));
    assert_eq!(
        graded_after.due_at,
        Some(GRADED_AT[2] + 2 * DAY_MS),
        "the maximum interval caps it"
    );
    assert_eq!(card(&db, &new_card), new_before, "a new card stays");
}

#[test]
fn rescheduling_a_missing_algorithm_is_refused() {
    let db = test_db();

    let error = algorithms::reschedule_algorithm_cards(&db, "missing").expect_err("a missing algorithm");

    assert_eq!(error.code, error_codes::NOT_FOUND_ALGORITHMS_RESCHEDULE_ALGORITHM);
}

#[test]
fn a_weight_past_f32_or_a_byte_order_mark_works_wherever_a_preset_is_used() {
    for weights in [
        FOUND_WEIGHTS.replacen("11.7841", "1e39", 1),
        FOUND_WEIGHTS.replacen("11.7841", "\u{feff}11.7841", 1),
    ] {
        let db = test_db();
        let saved = add_algorithm(&db, "Saved");
        let odd = add_algorithm_with_weights(&db, "Odd", &weights);
        let template = add_template(&db, "Basic");
        let deck = add_deck(&db, &saved, &template, "Spanish");
        let content = AlgorithmFSRS {
            weights: weights.clone(),
            ..fsrs_algorithm_content()
        };

        algorithms::update_algorithm(
            &db,
            UpdateAlgorithmData {
                id: saved.clone(),
                values: update_values("Saved", content, None),
            },
        )
        .unwrap_or_else(|err| panic!("a preset saves with {weights:?}: {err:?}"));
        algorithms::delete_algorithm(
            &db,
            DeleteAlgorithmData {
                id: saved,
                successor_id: Some(odd.clone()),
            },
        )
        .unwrap_or_else(|err| panic!("a preset with {weights:?} succeeds another: {err:?}"));
        let other = add_algorithm(&db, "Other");
        for algorithm_id in [other, odd] {
            decks::update_deck(
                &db,
                UpdateDeckData {
                    id: deck.clone(),
                    values: UpdateDeckValues {
                        title: "Spanish".to_string(),
                        algorithm_id,
                        template_id: template.clone(),
                        notes: None,
                        description: None,
                        parent_id: None,
                    },
                },
            )
            .unwrap_or_else(|err| panic!("a deck moves to a preset with {weights:?}: {err:?}"));
        }
    }
}

fn review_count(db: &Database) -> i64 {
    db.with_conn(|conn| Ok(conn.query_row("SELECT COUNT(*) FROM reviews", [], |row| row.get(0))?))
        .expect("reviews count")
}

#[test]
fn deleting_an_algorithm_replays_only_its_decks_cards_with_the_successors_weights() {
    let db = test_db();
    let doomed = add_algorithm(&db, "Old");
    let successor = add_algorithm_with_weights(&db, "New", FOUND_WEIGHTS);
    let template = add_template(&db, "Basic");
    let moved_deck = add_deck(&db, &doomed, &template, "Moved");
    let kept_deck = add_deck(&db, &successor, &template, "Kept");
    let moved = add_graded_card(&db, &moved_deck, &template, &GRADED_AT, true);
    let kept = add_graded_card(&db, &kept_deck, &template, &GRADED_AT, true);
    let [moved_before, kept_before] = [&moved, &kept].map(|id| card(&db, id));

    algorithms::delete_algorithm(
        &db,
        DeleteAlgorithmData {
            id: doomed,
            successor_id: Some(successor.clone()),
        },
    )
    .expect("delete should succeed");

    let history = get_optimization_input(&db, &successor).unwrap().reviews;
    let replayed = replay_card_memories(FOUND_WEIGHTS, &history).unwrap()[&moved];
    let expected = Card {
        stability: replayed.stability,
        stability_fast: replayed.stability_fast,
        difficulty: replayed.difficulty,
        ..moved_before.clone()
    };
    assert_ne!(expected, moved_before, "the replay moves the stored memory");
    assert_eq!(card(&db, &moved), expected, "a moved card takes the successor's memory");
    assert_eq!(
        card(&db, &kept),
        kept_before,
        "a card already on the successor is not replayed"
    );
}
