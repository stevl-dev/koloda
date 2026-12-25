use koloda::app::error::error_codes;
use koloda::domain::decks::DeleteDeckData;
use koloda::domain::seed_ids::{SEED_ALGORITHM_SIMPLE_ID, SEED_TEMPLATE_TYPE_ID};
use koloda::repo::decks;
use koloda_sync::error::SyncError;
use koloda_sync_proto::registry::{Kind, Lane};
use uuid::Uuid;

use crate::common::{system_ms, Fault, Space};
use crate::fixtures::{raw_entry_with_card, review};

#[test]
fn two_devices_converge_on_edits_grades_and_deletes() {
    let space = Space::new();
    let a = &space.device;
    let library = a.library();
    a.engine.sync_now().expect("A pushes its library");
    let b = space.server.join(a);
    b.engine.sync_now().expect("B pulls the library");
    assert!(b.has_card(&library.card), "B holds A's card");

    b.edit_card(&library.card, "edited on B");
    b.grade(&library.card);
    a.update_deck(&library.deck, "Renamed on A", &library.algorithm, &library.template);
    a.engine.sync_now().expect("A pushes its rename");
    b.engine
        .sync_now()
        .expect("B pushes its edit and grade, and pulls the rename");
    a.engine.sync_now().expect("A pulls the edit and grade");

    assert_eq!(a.card_front(&library.card), "edited on B");
    assert_eq!(a.reviews(&library.card), 1, "B's grade reaches A");
    assert_eq!(
        b.deck(&library.deck).map(|deck| deck.title).as_deref(),
        Some("Renamed on A")
    );

    decks::delete_deck(
        &a.db,
        DeleteDeckData {
            id: library.deck.clone(),
        },
    )
    .expect("A deletes the deck");
    a.engine.sync_now().expect("A pushes the delete");
    let changed = b.engine.sync_now().expect("B pulls the delete");

    assert!(b.deck(&library.deck).is_none(), "the deck is gone on B");
    assert!(!b.has_card(&library.card), "with its card");
    assert_eq!(b.reviews(&library.card), 0, "and the card's review");
    assert!(
        changed.contains(&Kind::Decks) && changed.contains(&Kind::Cards),
        "{changed:?}"
    );
}

// WHY: the stores' own cases pin the refusal; this one pins that pulled grades reach the check, on both devices.
#[test]
fn a_lesson_left_open_does_not_undo_grades_from_another_device() {
    let space = Space::new();
    let computer = &space.device;
    let card = computer.library().card;
    computer.grade_at(&card, 1, -3 * 86_400_000);
    computer.engine.sync_now().expect("the computer pushes its library");
    let phone = space.server.join(computer);
    phone.engine.sync_now().expect("the phone pulls the card");
    let loaded = computer.last_reviewed_at(&card);

    phone.grade_at(&card, 2, -7_200_000);
    phone.grade_at(&card, 3, -3_600_000);
    let graded_on_phone = phone.last_reviewed_at(&card);
    phone.engine.sync_now().expect("the phone pushes its grades");
    computer.engine.sync_now().expect("the computer pulls them");
    let now = i64::try_from(system_ms()).expect("now fits");
    let refused = computer
        .grade_loaded(&card, 2, now, loaded)
        .expect_err("the lesson's copy is old");
    computer.engine.sync_now().expect("the computer syncs");
    phone.engine.sync_now().expect("the phone syncs");

    assert_eq!(refused.code, error_codes::DB_UPDATE);
    for device in [computer, &phone] {
        assert_eq!(device.last_reviewed_at(&card), graded_on_phone);
        assert_eq!(device.reviews(&card), 3, "the first grade and the phone's two");
    }
}

#[test]
fn a_review_pushed_while_hot_is_pulled_waits_for_its_card() {
    let space = Space::new();
    let library = space.device.library();
    space.device.engine.sync_now().expect("the library is pushed");
    let now = i64::try_from(system_ms()).expect("now fits");
    // WHY: a review already in `cold` makes the first round pull `cold` at all.
    space.raw_push(
        &Uuid::now_v7().to_string(),
        Some(&library.card),
        space.raw_stamp(0),
        &review(&library.card, now),
    );
    let (card, writes) = raw_entry_with_card(&library.deck, &library.template, now);
    let stamp = space.raw_stamp(0);
    let mut items: Vec<_> = writes
        .into_iter()
        .map(|(id, parent, payload)| (id, parent, stamp, payload))
        .collect();
    items.push((
        Uuid::now_v7().to_string(),
        Some(card.clone()),
        stamp,
        review(&card, now),
    ));
    let push = space.raw_request(items);
    // The raw client pushes a card and its review right after the engine's first `hot` page is read.
    space.device.transport.fault_on("lane=hot", Fault::After(vec![push]));

    space.device.engine.sync_now().expect("the cycle runs");

    assert_eq!(space.device.reviews(&library.card), 1, "the earlier review arrives");
    assert!(space.device.has_card(&card), "the card arrives in a later round");
    assert_eq!(
        space.device.reviews(&card),
        1,
        "the review is pulled after its card, never dropped for a missing parent"
    );
}

#[test]
fn a_clock_off_by_more_than_five_minutes_pauses_push_and_apply() {
    for (offset_minutes, is_paused) in [(6, true), (-6, true), (4, false), (-4, false)] {
        let space = Space::new();
        space.server.clock.set_offset(offset_minutes * 60 * 1000);
        space.device.library();
        let pending = space.device.outbox().len();
        let sent = space.device.transport.sent().len();

        let result = space.device.engine.sync_now();

        if is_paused {
            assert!(
                matches!(result, Err(SyncError::ClockSkew { .. })),
                "{offset_minutes} min: {result:?}"
            );
            assert_eq!(
                space.device.transport.sent().len(),
                sent + 1,
                "{offset_minutes} min: only the device record is read"
            );
            assert_eq!(
                space.device.outbox().len(),
                pending,
                "{offset_minutes} min: nothing is pushed"
            );
        } else {
            let error = result.err();
            assert!(error.is_none(), "{offset_minutes} min: {error:?}");
            assert!(
                space.device.outbox().is_empty(),
                "{offset_minutes} min: the outbox is pushed"
            );
        }
    }
}

#[test]
fn a_dangling_learning_default_is_repaired_after_catch_up_and_pushed() {
    let space = Space::new();
    let library = space.device.library();
    space.device.engine.sync_now().expect("the library is pushed");
    let b = space.server.join(&space.device);
    assert_eq!(
        b.learning_defaults(),
        (SEED_ALGORITHM_SIMPLE_ID.to_string(), SEED_TEMPLATE_TYPE_ID.to_string()),
        "a blank joiner's defaults name the seed ids, which this space never held"
    );

    b.engine.sync_now().expect("B syncs");

    assert_eq!(
        b.learning_defaults(),
        (library.algorithm.clone(), library.template.clone()),
        "the defaults move to the live rows once B has caught up"
    );
    assert!(b.outbox().is_empty(), "the repair is pushed in the same call");
    let b_id = b.state().expect("B is enrolled").device_id;
    let repairs = space
        .raw_pull(Lane::Hot, 0)
        .entries
        .into_iter()
        .filter(|entry| entry.sender == *b_id.as_bytes())
        .count();
    assert_eq!(repairs, 2, "both default pointers reach the server");
}

#[test]
fn a_seq_the_file_dropped_is_not_taken_for_another_copy() {
    let space = Space::new();
    let library = space.device.library();
    space.device.engine.sync_now().expect("the library is pushed");
    // A second save of the same group replaces the unsent row at a new seq, so the first seq is never pushed.
    space
        .device
        .update_deck(&library.deck, "Renamed", &library.algorithm, &library.template);
    space
        .device
        .update_deck(&library.deck, "Renamed again", &library.algorithm, &library.template);
    for _ in 0..4 {
        space.device.transport.fault_on("/push", Fault::LoseReply);
    }
    let lost = space.device.engine.sync_now();
    assert!(matches!(lost, Err(SyncError::Transport { .. })), "{lost:?}");

    let error = space.device.engine.sync_now().err();

    assert!(
        error.is_none(),
        "the record is ahead of what the file saw consumed, but every receipt there is the file's own row: {error:?}"
    );
    assert!(space.device.outbox().is_empty(), "the replay settles the rename");
}
