use koloda::app::db::Database;
use koloda::domain::algorithms::DeleteAlgorithmData;
use koloda::domain::cards::Card;
use koloda::domain::decks::{UpdateDeckData, UpdateDeckValues};
use koloda::domain::optimizer::replay_card_memories;
use koloda::domain::seed_ids::SEED_ALGORITHM_SIMPLE_ID;
use koloda::domain::settings::SettingsName;
use koloda::domain::templates::DeleteTemplateData;
use koloda::repo::algorithms::{delete_algorithm, get_algorithm, get_algorithms};
use koloda::repo::cards::get_card;
use koloda::repo::decks::get_deck;
use koloda::repo::optimizer::get_optimization_input;
use koloda::repo::settings::get_settings;
use koloda::repo::sync::repair::repair_dangling_defaults;
use koloda::repo::sync::restamp::restamp_local_cohorts;
use koloda::repo::sync::switch::switch_device;
use koloda::repo::templates::{delete_template, get_template, get_templates};
use koloda_sync_proto::hlc::Stamp;
use koloda_sync_proto::payload::{DeckAlgorithm, DeckCreate, Delete, InitialProductTs, Payload};
use koloda_sync_proto::registry::{Group, Kind};
use uuid::Uuid;

use crate::common::fixtures::{
    add_algorithm, add_algorithm_with_weights, add_card, add_deck, add_graded_card, add_template, FOUND_WEIGHTS,
};
use crate::common::sync::{
    apply, count, hot_page, outbox, register, replica, sealed, seeded_replica, stamp, starter, FakeSpace,
};

const OLD_MS: u64 = 1_000_000_000_000;
const NEW_MS: u64 = 4_000_000_000_000;
const DECK: &str = "01920000-0000-7000-8000-0000000000d1";
const GONE: &str = "01920000-0000-7000-8000-0000000000ff";

fn repoint_deck(db: &Database, id: &str, algorithm_id: Option<&str>, template_id: Option<&str>) {
    let deck = get_deck(db, id).expect("deck reads").expect("deck exists");
    koloda::repo::decks::update_deck(
        db,
        UpdateDeckData {
            id: id.to_string(),
            values: UpdateDeckValues {
                title: deck.title,
                algorithm_id: algorithm_id.map_or(deck.algorithm_id, str::to_string),
                template_id: template_id.map_or(deck.template_id, str::to_string),
                notes: deck.notes,
                parent_id: None,
            },
        },
    )
    .expect("deck repoints");
}

/// Pushes and pulls every replica until nothing new is left to exchange.
fn settle(space: &mut FakeSpace, replicas: &[&Database]) {
    for _ in 0..4 {
        for replica in replicas {
            space.push(replica);
        }
        for replica in replicas {
            space.pull(replica);
        }
    }
}

fn deck_pointers(db: &Database, id: &str) -> (String, String) {
    let deck = get_deck(db, id).expect("deck reads").expect("deck exists");
    (deck.algorithm_id, deck.template_id)
}

fn algorithm_tombstone(successor: Option<&str>) -> Payload {
    Payload::Delete {
        kind: Kind::Algorithms,
        delete: Delete {
            successor: successor.map(str::to_string),
        },
    }
}

fn learning_default(db: &Database, key: &str) -> String {
    get_settings(db, SettingsName::Learning)
        .expect("learning settings read")
        .expect("learning settings exist")
        .content
        .pointer(&format!("/defaults/{key}"))
        .and_then(serde_json::Value::as_str)
        .expect("the default is an id")
        .to_string()
}

#[test]
fn a_deck_switched_to_an_algorithm_deleted_with_a_successor_follows_the_successor() {
    for is_switch_pushed_first in [true, false] {
        let (a, b) = (replica(), replica());
        let doomed = add_algorithm(&a, "Doomed");
        let successor = add_algorithm(&a, "Successor");
        let template = add_template(&a, "Basic");
        let on_doomed = add_deck(&a, &doomed, &template, "On doomed");
        let switched = add_deck(&a, &successor, &template, "Switched");
        let mut space = FakeSpace::default();
        space.push(&a);
        space.pull(&b);

        delete_algorithm(
            &a,
            DeleteAlgorithmData {
                id: doomed.clone(),
                successor_id: Some(successor.clone()),
            },
        )
        .unwrap();
        repoint_deck(&b, &switched, Some(&doomed), None);

        let order: [&Database; 2] = if is_switch_pushed_first { [&b, &a] } else { [&a, &b] };
        settle(&mut space, &order);

        for (name, db) in [("A", &a), ("B", &b)] {
            let case = format!("replica {name}, switch pushed first: {is_switch_pushed_first}");
            assert_eq!(deck_pointers(db, &on_doomed).0, successor, "{case}");
            assert_eq!(deck_pointers(db, &switched).0, successor, "{case}");
            assert!(get_algorithm(db, &doomed).unwrap().is_none(), "{case}");
        }
    }
}

#[test]
fn an_algorithm_repair_racing_a_template_change_on_the_same_deck_keeps_both() {
    for is_template_change_pushed_first in [true, false] {
        let (a, b) = (replica(), replica());
        let doomed = add_algorithm(&a, "Doomed");
        let successor = add_algorithm(&a, "Successor");
        let (basic, cloze) = (add_template(&a, "Basic"), add_template(&a, "Cloze"));
        let deck = add_deck(&a, &doomed, &basic, "Spanish");
        let mut space = FakeSpace::default();
        space.push(&a);
        space.pull(&b);

        delete_algorithm(
            &a,
            DeleteAlgorithmData {
                id: doomed.clone(),
                successor_id: Some(successor.clone()),
            },
        )
        .unwrap();
        repoint_deck(&b, &deck, None, Some(&cloze));

        let order: [&Database; 2] = if is_template_change_pushed_first {
            [&b, &a]
        } else {
            [&a, &b]
        };
        settle(&mut space, &order);

        for (name, db) in [("A", &a), ("B", &b)] {
            assert_eq!(
                deck_pointers(db, &deck),
                (successor.clone(), cloze.clone()),
                "replica {name}, template change pushed first: {is_template_change_pushed_first}"
            );
        }
    }
}

#[test]
fn a_dead_pointer_without_a_live_successor_repairs_to_the_lowest_live_id() {
    for successor in [None, Some(GONE), Some("live")] {
        let b = replica();
        let doomed = add_algorithm(&b, "Doomed");
        let live = [add_algorithm(&b, "First"), add_algorithm(&b, "Second")];
        let template = add_template(&b, "Basic");
        let deck = add_deck(&b, &doomed, &template, "Spanish");
        let successor = successor.map(|successor| {
            if successor == "live" {
                live[1].as_str()
            } else {
                successor
            }
        });
        let expected = match successor {
            Some(id) if id != GONE => id.to_string(),
            _ => live.iter().min().expect("two live algorithms").clone(),
        };

        let remote = Uuid::now_v7();
        apply(
            &b,
            &hot_page(
                remote,
                vec![sealed(
                    &doomed,
                    None,
                    stamp(remote, NEW_MS),
                    &algorithm_tombstone(successor),
                )],
                1,
            ),
        )
        .unwrap();

        assert_eq!(deck_pointers(&b, &deck).0, expected, "successor {successor:?}");
        let repair = outbox(&b).into_iter().last().expect("the repair is captured");
        assert_eq!(
            repair.payload,
            Payload::DeckAlgorithm(DeckAlgorithm {
                algorithm_id: expected.clone(),
                updated_at: None,
            }),
            "successor {successor:?}"
        );
        assert!(
            repair.envelope.header.stamp.hlc > stamp(remote, NEW_MS).hlc,
            "the repair beats the tombstone it follows"
        );
    }
}

#[test]
fn concurrent_deletes_of_the_last_two_algorithms_converge_on_a_default() {
    let (a, b) = (replica(), replica());
    let first = add_algorithm(&a, "First");
    let second = add_algorithm(&a, "Second");
    let template = add_template(&a, "Basic");
    let deck = add_deck(&a, &first, &template, "Spanish");
    let mut space = FakeSpace::default();
    space.push(&a);
    space.pull(&b);

    delete_algorithm(
        &a,
        DeleteAlgorithmData {
            id: first.clone(),
            successor_id: Some(second.clone()),
        },
    )
    .unwrap();
    delete_algorithm(
        &b,
        DeleteAlgorithmData {
            id: second.clone(),
            successor_id: None,
        },
    )
    .unwrap();
    settle(&mut space, &[&a, &b]);

    let ids = |db: &Database| -> Vec<String> { get_algorithms(db).unwrap().into_iter().map(|a| a.id).collect() };
    assert_eq!(ids(&a), ids(&b));
    assert!(!ids(&a).contains(&first) && !ids(&a).contains(&second));
    assert!(get_algorithms(&a)
        .unwrap()
        .iter()
        .all(|algorithm| algorithm.title == "Starter algorithm"));
    let pointer = deck_pointers(&a, &deck).0;
    assert_eq!(pointer, deck_pointers(&b, &deck).0);
    assert!(ids(&a).contains(&pointer));
}

#[test]
fn concurrent_deletes_of_the_last_two_templates_converge_on_a_default() {
    let (a, b) = (replica(), replica());
    let algorithm = add_algorithm(&a, "FSRS");
    let first = add_template(&a, "First");
    let second = add_template(&a, "Second");
    let deck = add_deck(&a, &algorithm, &first, "Spanish");
    let mut space = FakeSpace::default();
    space.push(&a);
    space.pull(&b);

    repoint_deck(&a, &deck, None, Some(&second));
    delete_template(&a, DeleteTemplateData { id: first.clone() }).unwrap();
    delete_template(&b, DeleteTemplateData { id: second.clone() }).unwrap();
    settle(&mut space, &[&a, &b]);

    let ids = |db: &Database| -> Vec<String> { get_templates(db).unwrap().into_iter().map(|t| t.id).collect() };
    assert_eq!(ids(&a), ids(&b));
    assert!(!ids(&a).contains(&first) && !ids(&a).contains(&second));
    let pointer = deck_pointers(&a, &deck).1;
    assert_eq!(pointer, deck_pointers(&b, &deck).1);
    assert_eq!(get_template(&a, &pointer).unwrap().unwrap().title, "Starter template");
}

#[test]
fn a_card_created_under_a_template_deleted_on_the_other_replica_is_dropped() {
    for is_card_pushed_first in [true, false] {
        let (a, b) = (replica(), replica());
        let algorithm = add_algorithm(&a, "FSRS");
        let kept = add_template(&a, "Kept");
        let doomed = add_template(&a, "Doomed");
        let deck = add_deck(&a, &algorithm, &kept, "Spanish");
        let mut space = FakeSpace::default();
        space.push(&a);
        space.pull(&b);

        delete_template(&a, DeleteTemplateData { id: doomed.clone() }).unwrap();
        let card = add_card(&b, &deck, &doomed, "hola");

        let order: [&Database; 2] = if is_card_pushed_first { [&b, &a] } else { [&a, &b] };
        settle(&mut space, &order);

        for (name, db) in [("A", &a), ("B", &b)] {
            let case = format!("replica {name}, card pushed first: {is_card_pushed_first}");
            assert!(get_card(db, &card).unwrap().is_none(), "{case}");
            assert!(get_template(db, &doomed).unwrap().is_none(), "{case}");
            assert_eq!(
                count(db, "SELECT COUNT(*) FROM sync_outbox WHERE kind = 'cards'"),
                0,
                "{case}"
            );
        }
    }
}

#[test]
fn a_pointer_arriving_for_a_deleted_algorithm_is_repaired_only_if_it_would_win() {
    for (pointer_ms, is_repaired) in [(NEW_MS + 10, true), (OLD_MS, false)] {
        let b = replica();
        let doomed = add_algorithm(&b, "Doomed");
        let successor = add_algorithm(&b, "Successor");
        let other = add_algorithm(&b, "Other");
        let template = add_template(&b, "Basic");
        let deck = add_deck(&b, &other, &template, "Spanish");
        let remote = Uuid::now_v7();
        apply(
            &b,
            &hot_page(
                remote,
                vec![sealed(
                    &doomed,
                    None,
                    stamp(remote, NEW_MS),
                    &algorithm_tombstone(Some(&successor)),
                )],
                1,
            ),
        )
        .unwrap();

        let pointer = Payload::DeckAlgorithm(DeckAlgorithm {
            algorithm_id: doomed.clone(),
            updated_at: None,
        });
        apply(
            &b,
            &hot_page(
                remote,
                vec![sealed(&deck, None, stamp(remote, pointer_ms), &pointer)],
                2,
            ),
        )
        .unwrap();

        let expected = if is_repaired { &successor } else { &other };
        assert_eq!(&deck_pointers(&b, &deck).0, expected, "pointer at {pointer_ms}");
        let pending = outbox(&b)
            .into_iter()
            .find(|entry| entry.envelope.header.id == deck && entry.envelope.header.group == Some(Group::Algorithm))
            .expect("the deck pointer is pending");
        assert_eq!(
            pending.payload,
            Payload::DeckAlgorithm(DeckAlgorithm {
                algorithm_id: expected.clone(),
                updated_at: None,
            }),
            "pointer at {pointer_ms}: only a repair replaces the pending pointer"
        );
    }
}

#[test]
fn a_learning_default_naming_no_live_row_is_repaired_after_catch_up() {
    for has_other_algorithm in [true, false] {
        let b = seeded_replica();
        let other = has_other_algorithm.then(|| add_algorithm(&b, "Other"));
        let template_default = learning_default(&b, "template");
        // WHY: a joiner deletes an untouched seed row the space does not hold, leaving its stamp-zero default behind.
        b.with_conn(|conn| {
            conn.execute(
                "DELETE FROM algorithms WHERE id = ?1",
                rusqlite::params![SEED_ALGORITHM_SIMPLE_ID],
            )?;
            Ok(())
        })
        .unwrap();

        let changed = repair_dangling_defaults(&b, &starter()).unwrap();

        let repaired = learning_default(&b, "algorithm");
        match &other {
            Some(other) => assert_eq!(&repaired, other),
            None => assert_eq!(
                get_algorithm(&b, &repaired).unwrap().unwrap().title,
                "Starter algorithm"
            ),
        }
        assert_eq!(learning_default(&b, "template"), template_default);
        assert!(changed.contains(&Kind::SettingsLearning));
        assert!(
            outbox(&b).iter().any(|entry| entry.envelope.header.id == "learning"),
            "the repaired default is published"
        );
    }
}

#[test]
fn a_deck_create_with_no_live_template_gets_a_new_default_as_its_placeholder() {
    let b = replica();
    add_algorithm(&b, "FSRS");
    let remote = Uuid::now_v7();
    let create = Payload::DeckCreate(DeckCreate {
        title: "Remote".to_string(),
        notes: None,
        created_at: 1,
        initial_product_ts: InitialProductTs::new(),
        legacy_product_ts_floor: None,
    });

    let changed = apply(
        &b,
        &hot_page(remote, vec![sealed(DECK, None, stamp(remote, NEW_MS), &create)], 1),
    )
    .unwrap();

    let (_, template) = deck_pointers(&b, DECK);
    assert_eq!(get_template(&b, &template).unwrap().unwrap().title, "Starter template");
    assert!(changed.contains(&Kind::Templates));
    assert!(outbox(&b).iter().any(|entry| entry.envelope.header.id == template));
}

const GRADED_AT: [i64; 2] = [1_767_261_600_000, 1_767_261_600_000 + 3 * 86_400_000];

fn card(db: &Database, id: &str) -> Card {
    get_card(db, id).expect("card reads").expect("card exists")
}

/// The card as it was, with the memory its reviews replay to under `FOUND_WEIGHTS` in `algorithm`'s decks.
fn replayed(db: &Database, algorithm: &str, before: &Card) -> Card {
    let history = get_optimization_input(db, algorithm).expect("reviews read").reviews;
    let memories = replay_card_memories(FOUND_WEIGHTS, &history).expect("replay runs");
    let memory = memories.get(&before.id).expect("the card has a full history");
    Card {
        stability: memory.stability,
        stability_fast: memory.stability_fast,
        difficulty: memory.difficulty,
        ..before.clone()
    }
}

/// The ids of the pending card schedules, and whether each shares a commit with the deck's algorithm pointer.
fn pending_cards(db: &Database, deck: &str) -> Vec<(String, bool)> {
    let entries = outbox(db);
    let pointer = entries
        .iter()
        .find(|entry| entry.envelope.header.id == deck && entry.envelope.header.group == Some(Group::Algorithm))
        .expect("the deck pointer is pending");
    entries
        .iter()
        .filter(|entry| entry.envelope.header.group == Some(Group::Scheduling))
        .map(|entry| {
            (
                entry.envelope.header.id.clone(),
                entry.envelope.header.commit_id == pointer.envelope.header.commit_id,
            )
        })
        .collect()
}

/// Applies another device's delete of `algorithm`, in the page that ends at `seq`.
fn delete_remotely(db: &Database, algorithm: &str, successor: &str, seq: i64) {
    let remote = Uuid::now_v7();
    let tombstone = algorithm_tombstone(Some(successor));
    let envelopes = vec![sealed(algorithm, None, stamp(remote, NEW_MS), &tombstone)];
    apply(db, &hot_page(remote, envelopes, seq)).expect("the tombstone applies");
}

fn pending_stamp(db: &Database, id: &str, group: Group) -> Stamp {
    outbox(db)
        .into_iter()
        .map(|entry| entry.envelope.header)
        .find(|header| header.id == id && header.group == Some(group))
        .expect("the group is pending")
        .stamp
}

#[test]
fn a_repair_keeps_the_stamps_right_after_the_writes_it_replaces() {
    let b = replica();
    let doomed = add_algorithm(&b, "Doomed");
    let successor = add_algorithm_with_weights(&b, "Successor", FOUND_WEIGHTS);
    let template = add_template(&b, "Basic");
    let deck = add_deck(&b, &doomed, &template, "Spanish");
    let graded = add_graded_card(&b, &deck, &template, &GRADED_AT, true);
    FakeSpace::default().push(&b);
    let replaced = [
        register(&b, "decks", &deck, "algorithm").expect("the pointer has a register"),
        register(&b, "cards", &graded, "scheduling").expect("the schedule has a register"),
    ];

    delete_remotely(&b, &doomed, &successor, 1);

    let stamps = || {
        [
            pending_stamp(&b, &deck, Group::Algorithm),
            pending_stamp(&b, &graded, Group::Scheduling),
        ]
    };
    let repaired = stamps();
    for (repair, replaced) in repaired.iter().zip(&replaced) {
        assert_eq!(repair.hlc.raw(), replaced.hlc.raw() + 1);
    }

    // WHY: neither may lift a repair above a choice that another device made since.
    restamp_local_cohorts(&b, NEW_MS + 1).expect("the cohorts re-stamp");
    switch_device(&b, Uuid::now_v7(), &[], &starter(), NEW_MS + 2, false, None).expect("the file switches");
    assert_eq!(stamps(), repaired);
}

#[test]
fn a_choice_made_right_after_a_repair_beats_it() {
    let b = replica();
    let doomed = add_algorithm(&b, "Doomed");
    let (successor, chosen) = (add_algorithm(&b, "Successor"), add_algorithm(&b, "Chosen"));
    let template = add_template(&b, "Basic");
    let deck = add_deck(&b, &successor, &template, "Spanish");
    FakeSpace::default().push(&b);
    delete_remotely(&b, &doomed, &successor, 1);
    // The pointer's stamp is ahead of this device's wall clock, so the clock's next one is right after it as well.
    let remote = Uuid::now_v7();
    let pointer = Payload::DeckAlgorithm(DeckAlgorithm {
        algorithm_id: doomed,
        updated_at: None,
    });
    let envelopes = vec![sealed(&deck, None, stamp(remote, NEW_MS), &pointer)];
    apply(&b, &hot_page(remote, envelopes, 2)).expect("the pointer applies");
    let repair = pending_stamp(&b, &deck, Group::Algorithm);
    assert_eq!(repair.hlc.raw(), stamp(remote, NEW_MS).hlc.raw() + 1);

    repoint_deck(&b, &deck, Some(&chosen), None);

    assert!(pending_stamp(&b, &deck, Group::Algorithm).hlc > repair.hlc);
}

#[test]
fn a_repair_of_an_unsent_deck_reaches_the_space_after_its_creates_take_new_stamps() {
    let b = replica();
    let mut algorithms = [add_algorithm(&b, "First"), add_algorithm(&b, "Second")];
    algorithms.sort();
    let [lowest, successor] = algorithms;
    let doomed = add_algorithm_with_weights(&b, "Doomed", FOUND_WEIGHTS);
    let template = add_template(&b, "Basic");
    let mut space = FakeSpace::default();
    space.push(&b);
    let deck = add_deck(&b, &doomed, &template, "Spanish");
    let graded = add_graded_card(&b, &deck, &template, &GRADED_AT, true);

    delete_remotely(&b, &doomed, &successor, 1);
    let later = pending_stamp(&b, &deck, Group::Create).hlc.wall_ms() + 60_000;
    // WHY: moves the clock's floor below `later`, as the tombstone's own far-ahead stamp does not.
    b.with_conn(|conn| {
        conn.execute("UPDATE sync_state SET stable_hlc = 0 WHERE id = 1", [])?;
        Ok(())
    })
    .unwrap();
    switch_device(&b, Uuid::now_v7(), &[], &starter(), later, false, None).expect("the file switches");
    space.push(&b);
    let a = replica();
    space.pull(&a);

    assert_ne!(successor, lowest, "a dropped repair leaves the deck on the lowest id");
    assert_eq!(deck_pointers(&a, &deck).0, successor);
    assert_eq!(card(&a, &graded).reps, 2, "the grades arrive with the repair");
    assert_eq!(card(&a, &graded), card(&b, &graded));
}

#[test]
fn a_placeholder_moves_off_a_deleted_algorithm_without_being_published() {
    let b = replica();
    let mut algorithms = [add_algorithm(&b, "First"), add_algorithm(&b, "Second")];
    algorithms.sort();
    let [placeholder, successor] = algorithms;
    add_template(&b, "Basic");
    FakeSpace::default().push(&b);
    let remote = Uuid::now_v7();
    let create = Payload::DeckCreate(DeckCreate {
        title: "Remote".to_string(),
        notes: None,
        created_at: 1,
        initial_product_ts: InitialProductTs::new(),
        legacy_product_ts_floor: None,
    });
    let envelopes = vec![sealed(DECK, None, stamp(remote, OLD_MS), &create)];
    apply(&b, &hot_page(remote, envelopes, 1)).expect("the create applies");
    assert_eq!(deck_pointers(&b, DECK).0, placeholder);

    delete_remotely(&b, &placeholder, &successor, 2);

    assert_eq!(deck_pointers(&b, DECK).0, successor);
    assert!(outbox(&b).is_empty(), "the deck's own pointer is still on its way");
}

#[test]
fn an_applied_algorithm_delete_replays_the_cards_of_each_deck_it_repairs() {
    let b = replica();
    let doomed = add_algorithm(&b, "Doomed");
    let successor = add_algorithm_with_weights(&b, "Successor", FOUND_WEIGHTS);
    let template = add_template(&b, "Basic");
    let deck = add_deck(&b, &doomed, &template, "Spanish");
    let graded = add_graded_card(&b, &deck, &template, &GRADED_AT, true);
    let before = card(&b, &graded);
    let remote = Uuid::now_v7();

    let changed = apply(
        &b,
        &hot_page(
            remote,
            vec![sealed(
                &doomed,
                None,
                stamp(remote, NEW_MS),
                &algorithm_tombstone(Some(&successor)),
            )],
            1,
        ),
    )
    .unwrap();

    assert_eq!(deck_pointers(&b, &deck).0, successor);
    let expected = replayed(&b, &successor, &before);
    assert_ne!(expected, before, "the replay moves the stored memory");
    assert_eq!(
        card(&b, &graded),
        expected,
        "the repaired deck's card takes the successor's memory"
    );
    assert_eq!(
        pending_cards(&b, &deck),
        [(graded, true)],
        "the card goes out with the repair"
    );
    assert!(changed.contains(&Kind::Cards), "the shells refresh the cards");
}

#[test]
fn a_pointer_arriving_for_a_deleted_algorithm_replays_the_deck_with_the_repair_target() {
    let b = replica();
    let doomed = add_algorithm(&b, "Doomed");
    let successor = add_algorithm_with_weights(&b, "Successor", FOUND_WEIGHTS);
    let other = add_algorithm(&b, "Other");
    let template = add_template(&b, "Basic");
    let deck = add_deck(&b, &other, &template, "Spanish");
    let graded = add_graded_card(&b, &deck, &template, &GRADED_AT, true);
    let before = card(&b, &graded);
    FakeSpace::default().push(&b);
    let remote = Uuid::now_v7();
    apply(
        &b,
        &hot_page(
            remote,
            vec![sealed(
                &doomed,
                None,
                stamp(remote, NEW_MS),
                &algorithm_tombstone(Some(&successor)),
            )],
            1,
        ),
    )
    .unwrap();
    assert_eq!(
        card(&b, &graded),
        before,
        "the deck does not use the doomed algorithm yet"
    );

    let pointer = Payload::DeckAlgorithm(DeckAlgorithm {
        algorithm_id: doomed,
        updated_at: None,
    });
    apply(
        &b,
        &hot_page(
            remote,
            vec![sealed(&deck, None, stamp(remote, NEW_MS + 10), &pointer)],
            2,
        ),
    )
    .unwrap();

    assert_eq!(deck_pointers(&b, &deck).0, successor);
    assert_eq!(card(&b, &graded), replayed(&b, &successor, &before));
    assert_eq!(pending_cards(&b, &deck), [(graded, true)]);
}

#[test]
fn a_template_repair_keeps_card_memory() {
    let b = replica();
    let algorithm = add_algorithm(&b, "FSRS");
    let doomed = add_template(&b, "Doomed");
    let kept = add_template(&b, "Kept");
    let deck = add_deck(&b, &algorithm, &doomed, "Spanish");
    let graded = add_graded_card(&b, &deck, &kept, &GRADED_AT, true);
    let before = card(&b, &graded);
    let remote = Uuid::now_v7();
    let tombstone = Payload::Delete {
        kind: Kind::Templates,
        delete: Delete { successor: None },
    };

    apply(
        &b,
        &hot_page(
            remote,
            vec![sealed(&doomed, None, stamp(remote, NEW_MS), &tombstone)],
            1,
        ),
    )
    .unwrap();

    assert_ne!(deck_pointers(&b, &deck).1, doomed, "the template pointer is repaired");
    assert_eq!(card(&b, &graded), before);
    assert!(outbox(&b)
        .iter()
        .all(|entry| entry.envelope.header.group != Some(Group::Scheduling)));
}
