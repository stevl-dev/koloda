use std::collections::{BTreeMap, HashSet};

use koloda::app::db::Database;
use koloda::domain::cards::{ResetCardsProgressData, SetCardsSuspendedData};
use koloda::domain::lessons::{GetLessonDataParams, LessonAmounts, LessonFilters};
use koloda::repo::sync::backfill::{backfill_batch, Backfill};
use koloda::repo::sync::outbox::note_write_schemas;
use koloda::repo::sync::SpaceRole;
use koloda::repo::{cards, lessons};
use koloda_sync_proto::payload::{CardScheduling, CardSuspended, Payload};
use koloda_sync_proto::registry::{Group, Kind, FIRST_SCHEMA};
use uuid::Uuid;

use crate::common::fixtures::{
    add_algorithm, add_deck, add_entry, add_reverse_template, add_template, card_entry_id, entry_card_ids,
    insert_card_row,
};
use crate::common::sync::{apply, enroll_as, enrolled_deck, held, hot_page, outbox, replica, sealed, stamp};
use crate::common::test_db;

fn suspend(db: &Database, ids: &[String], is_suspended: bool) {
    cards::set_cards_suspended(
        db,
        SetCardsSuspendedData {
            ids: ids.to_vec(),
            is_suspended,
        },
    )
    .expect("the cards are suspended or unsuspended");
}

fn is_suspended(db: &Database, id: &str) -> bool {
    cards::get_card(db, id)
        .expect("the card reads")
        .expect("the card exists")
        .is_suspended
}

fn suspended(is_suspended: bool) -> Payload {
    Payload::CardSuspended(CardSuspended { is_suspended })
}

fn write_cards_at_schema_2(db: &Database) -> usize {
    note_write_schemas(db, &BTreeMap::from([(Kind::Cards.as_wire().to_string(), 2)])).expect("the schemas are noted")
}

#[test]
fn a_lesson_draws_the_next_new_card_of_an_entry_whose_first_is_suspended() {
    let db = test_db();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_reverse_template(&db, "Reverse");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let entry = add_entry(&db, &deck, &template, "hola");
    let [first, second] = <[String; 2]>::try_from(entry_card_ids(&db, &entry)).expect("the entry has two cards");
    suspend(&db, &[first], true);

    let drawn = lessons::get_lesson_cards(
        &db,
        &GetLessonDataParams {
            due_at: 1_900_000_000_000,
            filters: LessonFilters::default(),
            amounts: LessonAmounts {
                untouched: 5,
                learn: 0,
                review: 0,
                total: 5,
            },
        },
    )
    .expect("the lesson reads");

    assert_eq!(drawn.iter().map(|card| &card.id).collect::<Vec<_>>(), [&second]);
}

#[test]
fn a_reset_leaves_a_suspended_card_suspended() {
    let db = test_db();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let card = insert_card_row(&db, &deck, &template, 2, Some(1_800_000_000_000), 1_727_000_000_000);
    suspend(&db, std::slice::from_ref(&card), true);

    cards::reset_cards_progress(
        &db,
        ResetCardsProgressData {
            ids: vec![card.clone()],
        },
    )
    .expect("the card resets");

    assert!(is_suspended(&db, &card));
}

#[test]
fn suspending_publishes_one_group_per_changed_card_in_cohorts() {
    let db = test_db();
    let fixture = enrolled_deck(&db);
    write_cards_at_schema_2(&db);
    let ids: Vec<String> = (0..2_500)
        .map(|_| insert_card_row(&db, &fixture.deck, &fixture.template, 0, None, 1_727_000_000_000))
        .collect();
    let before = outbox(&db).len();

    suspend(&db, &ids, true);
    suspend(&db, &ids, true);

    let written = outbox(&db).split_off(before);
    assert_eq!(
        written.iter().map(|row| &row.envelope.header.id).collect::<Vec<_>>(),
        ids.iter().collect::<Vec<_>>(),
        "each card once; the second call changes nothing and writes nothing"
    );
    assert!(written.iter().all(|row| row.payload == suspended(true)));
    assert_eq!(
        written[0].envelope.header.parent.as_deref(),
        Some(card_entry_id(&db, &ids[0]).as_str())
    );
    let commits: HashSet<_> = written.iter().map(|row| row.envelope.header.commit_id).collect();
    assert_eq!(commits.len(), 2, "a cohort per two thousand cards");
}

#[test]
fn a_later_grade_from_another_device_leaves_a_card_suspended() {
    let db = replica();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let entry = add_entry(&db, &deck, &template, "hola");
    let card = entry_card_ids(&db, &entry).remove(0);
    let remote = Uuid::now_v7();
    let grade = Payload::CardScheduling(CardScheduling {
        state: 2,
        due_at: Some(1_900_000_000_000),
        stability: 5.0,
        stability_fast: 2.0,
        difficulty: 5.0,
        scheduled_days: 5.0,
        learning_steps: 0,
        reps: 1,
        lapses: 0,
        last_reviewed_at: Some(1_800_000_000_000),
    });
    let page = |at: u64, to, payload: &Payload| {
        let envelope = sealed(&card, Some(&entry), stamp(remote, at), payload);
        hot_page(remote, vec![envelope], to)
    };

    apply(&db, &page(1_800_000_000_001, 1, &suspended(true))).expect("the suspend applies");
    apply(&db, &page(1_800_000_000_002, 2, &grade)).expect("the grade applies");

    let stored = cards::get_card(&db, &card)
        .expect("the card reads")
        .expect("the card exists");
    assert_eq!((stored.reps, stored.is_suspended), (1, true));

    apply(&db, &page(1_800_000_000_003, 3, &suspended(false))).expect("the unsuspend applies");
    assert!(!is_suspended(&db, &card));
}

#[test]
fn a_backfilled_cards_suspend_waits_for_cards_schema_2_while_its_create_goes_out() {
    let db = test_db();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let entry = add_entry(&db, &deck, &template, "hola");
    add_entry(&db, &deck, &template, "never suspended");
    let card = entry_card_ids(&db, &entry).remove(0);
    suspend(&db, std::slice::from_ref(&card), true);
    enroll_as(&db, SpaceRole::Creator);
    while backfill_batch(&db, 100, usize::MAX).expect("the backfill runs") == Backfill::Pending {}

    let create = outbox(&db)
        .into_iter()
        .find(|row| row.envelope.header.id == card && row.envelope.header.group == Some(Group::Create))
        .expect("the card's create is pending");
    assert_eq!(create.envelope.header.schema, FIRST_SCHEMA);
    let waiting = held(&db);
    assert_eq!(waiting.len(), 1, "only the suspended card writes the group");
    let header = &waiting[0].1.header;
    assert_eq!(waiting[0].0, "space_schema");
    assert_eq!(
        (
            header.id.as_str(),
            header.group,
            header.parent.as_deref(),
            header.schema
        ),
        (card.as_str(), Some(Group::Suspended), Some(entry.as_str()), 2)
    );

    assert_eq!(write_cards_at_schema_2(&db), 1);
    assert!(outbox(&db).iter().any(|row| row.payload == suspended(true)));
}
