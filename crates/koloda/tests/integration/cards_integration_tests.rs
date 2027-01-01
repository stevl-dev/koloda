use koloda::app::error::error_codes;
use koloda::domain::cards::{Card, ResetCardProgressData, UpdateCardProgress};
use koloda::domain::lessons::LessonResultData;
use koloda::domain::reviews::{GetReviewsData, InsertReviewData};
use koloda::repo::{cards, lessons, reviews};

use crate::common::card_content;
use crate::common::fixtures::{add_algorithm, add_card, add_deck, add_entry, add_template, entry_card_ids};
use crate::common::test_db;

#[test]
fn get_card_counts_groups_by_deck() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_a = add_deck(&db, &algorithm_id, &template_id, "Deck A");
    let deck_b = add_deck(&db, &algorithm_id, &template_id, "Deck B");

    add_card(&db, &deck_a, &template_id, "front one");
    add_card(&db, &deck_a, &template_id, "front two");
    add_card(&db, &deck_b, &template_id, "front three");

    let counts = cards::get_card_counts(&db).unwrap();

    let count_a = counts
        .iter()
        .find(|c| c.deck_id == deck_a)
        .map(|c| (c.count, c.entry_count));
    let count_b = counts
        .iter()
        .find(|c| c.deck_id == deck_b)
        .map(|c| (c.count, c.entry_count));
    assert_eq!(count_a, Some((2, 2)));
    assert_eq!(count_b, Some((1, 1)));
    // Decks without cards simply have no entry.
    assert!(counts
        .iter()
        .all(|c| c.deck_id != "01900000-0000-7000-8000-0000000f423f"));
}

#[test]
fn reset_card_progress_fails_with_not_found_when_card_is_missing() {
    let db = test_db();

    let err = cards::reset_card_progress(
        &db,
        ResetCardProgressData {
            id: "01900000-0000-7000-8000-0000000f423f".to_string(),
        },
    )
    .expect_err("resetting progress for a missing card should fail");

    assert_eq!(err.code, error_codes::NOT_FOUND_CARDS_RESET_CARD);
}

#[test]
fn reset_card_progress_removes_reviews_and_resets_progress_fields() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");
    let card_id = add_card(&db, &deck_id, &template_id, "question");

    lessons::submit_lesson_result(
        &db,
        LessonResultData {
            card: UpdateCardProgress {
                id: card_id.clone(),
                state: 2,
                due_at: 1_900_000_000_000,
                stability: 5.0,
                stability_fast: 0.0,
                difficulty: 5.0,
                scheduled_days: 3.0,
                learning_steps: 0,
                reps: 1,
                lapses: 0,
                last_reviewed_at: Some(1_800_000_000_000),
            },
            review: InsertReviewData {
                card_id: card_id.clone(),
                rating: 3,
                state: 2,
                due_at: 1_900_000_000_000,
                last_reviewed_at: None,
                reviewed_at: 1_900_000_000_000,
                stability: 5.0,
                stability_fast: 0.0,
                difficulty: 5.0,
                scheduled_days: 3.0,
                learning_steps: 0,
                time: 12,
                is_ignored: false,
            },
        },
    )
    .expect("lesson result should be persisted");

    let before = cards::get_card(&db, &card_id)
        .expect("card lookup should succeed")
        .expect("card should exist");
    let reset =
        cards::reset_card_progress(&db, ResetCardProgressData { id: card_id.clone() }).expect("reset should succeed");

    assert_eq!(reset.updated_at, before.updated_at);
    assert_eq!(reset.state, 0);
    assert_eq!(reset.reps, 0);
    assert_eq!(reset.lapses, 0);
    assert!(reset.scheduled_days.abs() < f64::EPSILON);
    assert!(reset.stability_fast.abs() < f64::EPSILON);
    assert_eq!(reset.learning_steps, 0);
    assert!(
        reset.stability.abs() < f64::EPSILON,
        "reset stability should be 0, got {}",
        reset.stability
    );
    assert!(
        reset.difficulty.abs() < f64::EPSILON,
        "reset difficulty should be 0, got {}",
        reset.difficulty
    );
    assert_eq!(reset.due_at, None);
    assert_eq!(reset.last_reviewed_at, None);

    let saved_reviews = reviews::get_reviews(
        &db,
        GetReviewsData {
            card_id: card_id.clone(),
        },
    )
    .expect("reviews query should succeed");
    assert!(saved_reviews.is_empty(), "reset should delete prior reviews");
}

#[test]
fn get_card_reads_its_entry_deck_template_and_content() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");
    let entry_id = add_entry(&db, &deck_id, &template_id, "question");
    let card_id = entry_card_ids(&db, &entry_id).remove(0);

    let card = cards::get_card(&db, &card_id).unwrap().expect("card should exist");

    assert!(card.created_at > 0, "created_at is stamped at insert");
    assert_eq!(
        card,
        Card {
            id: card_id,
            entry_id,
            layout_id: "01900000-0000-7000-8000-0000000000a1".to_string(),
            cloze_number: 0,
            deck_id,
            template_id,
            content: card_content("question", "answer"),
            tags: vec![],
            state: 0,
            due_at: None,
            stability: 0.0,
            stability_fast: 0.0,
            difficulty: 0.0,
            scheduled_days: 0.0,
            learning_steps: 0,
            reps: 0,
            lapses: 0,
            last_reviewed_at: None,
            is_suspended: false,
            created_at: card.created_at,
            updated_at: None,
        }
    );

    // Pin stored SQL is 0, not NULL: web reads these columns with `z.number()`.
    db.with_conn(|conn| {
        let (stability, difficulty): (Option<f64>, Option<f64>) = conn.query_row(
            "SELECT stability, difficulty FROM cards WHERE id = ?1",
            rusqlite::params![card.id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        assert_eq!(stability, Some(0.0));
        assert_eq!(difficulty, Some(0.0));
        Ok(())
    })
    .expect("stored columns should be 0, not NULL");
}
