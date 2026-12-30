use std::collections::BTreeMap;

use koloda::app::db::Database;
use koloda::domain::algorithms::CloneAlgorithmData;
use koloda::domain::decks::{DeleteDeckData, InsertDeckData, UpdateDeckData, UpdateDeckValues};
use koloda::domain::entries::UpdateEntriesTagsData;
use koloda::repo::algorithms::clone_algorithm;
use koloda::repo::cards::get_card;
use koloda::repo::decks;
use koloda::repo::entries::update_entries_tags;
use koloda::repo::sync::outbox::note_write_schemas;
use koloda_sync_proto::payload::{DeckParent, Delete, Payload};
use koloda_sync_proto::registry::{Group, Kind};
use uuid::Uuid;

use crate::common::fixtures::{
    add_algorithm, add_algorithm_with_weights, add_card, add_entry, add_graded_card, add_studied_deck, add_template,
    grade_card, insert_review_row, StudiedDeck, FOUND_WEIGHTS,
};
use crate::common::sync::{
    apply, cohort_sizes, count, enroll, enrolled_deck, hot_page, outbox, replica, sealed, stamp, DeckFixture, FakeSpace,
};
use crate::common::test_db;

#[test]
fn adding_a_deck_records_its_create_and_both_pointers_in_one_commit() {
    let db = test_db();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    enroll(&db);

    let deck = decks::add_deck(
        &db,
        InsertDeckData {
            title: "Spanish".to_string(),
            algorithm_id: algorithm.clone(),
            template_id: template.clone(),
            parent_id: None,
        },
    )
    .unwrap();

    let entries = outbox(&db);
    let groups: Vec<_> = entries.iter().map(|entry| entry.envelope.header.group).collect();
    assert_eq!(
        groups,
        [Some(Group::Create), Some(Group::Algorithm), Some(Group::Template)]
    );
    assert!(entries
        .iter()
        .all(|entry| entry.envelope.header.commit_id == entries[0].envelope.header.commit_id));
    assert!(entries.iter().all(|entry| entry.envelope.header.id == deck.id));

    let refs: Vec<_> = entries.iter().map(|entry| &entry.envelope.header.refs).collect();
    assert_eq!(refs[0].algorithm_id, None, "a deck create carries no pointers");
    assert_eq!(refs[1].algorithm_id.as_deref(), Some(algorithm.as_str()));
    assert_eq!(refs[2].template_id.as_deref(), Some(template.as_str()));
}

#[test]
fn editing_a_deck_records_only_the_groups_that_changed() {
    type Edit = fn(&mut UpdateDeckValues, &str, &str);
    let cases: [(Edit, Vec<Group>); 6] = [
        (|_, _, _| {}, vec![]),
        (
            |values, _, _| values.title = "Spanish verbs".to_string(),
            vec![Group::Title],
        ),
        (
            |values, _, _| values.notes = Some("irregular".to_string()),
            vec![Group::Notes],
        ),
        (
            |values, _, _| values.description = Some("by the author".to_string()),
            vec![Group::Description],
        ),
        (
            |values, algorithm, _| values.algorithm_id = algorithm.to_string(),
            vec![Group::Algorithm],
        ),
        (
            |values, _, template| values.template_id = template.to_string(),
            vec![Group::Template],
        ),
    ];

    for (edit, expected) in cases {
        let db = test_db();
        let other_algorithm = add_algorithm(&db, "Other");
        let other_template = add_template(&db, "Other");
        let DeckFixture {
            algorithm,
            template,
            deck,
        } = enrolled_deck(&db);
        raise_decks(&db);

        let mut values = UpdateDeckValues {
            title: "Spanish".to_string(),
            algorithm_id: algorithm,
            template_id: template,
            notes: None,
            description: None,
            parent_id: None,
        };
        edit(&mut values, &other_algorithm, &other_template);
        decks::update_deck(&db, UpdateDeckData { id: deck, values }).unwrap();

        let groups: Vec<_> = outbox(&db)
            .iter()
            .filter_map(|entry| entry.envelope.header.group)
            .collect();
        assert_eq!(groups, expected);
    }
}

/// Records that the space writes `decks` at this app's schema, so every group goes out.
fn raise_decks(db: &Database) {
    note_write_schemas(db, &BTreeMap::from([("decks".to_string(), Kind::Decks.spec().schema)]))
        .expect("the schemas are noted");
}

fn add_deck_under(db: &Database, fixture: &DeckFixture, title: &str, parent_id: Option<&str>) -> String {
    decks::add_deck(
        db,
        InsertDeckData {
            title: title.to_string(),
            algorithm_id: fixture.algorithm.clone(),
            template_id: fixture.template.clone(),
            parent_id: parent_id.map(str::to_string),
        },
    )
    .expect("the deck adds")
    .id
}

fn held_groups(db: &Database) -> Vec<String> {
    db.with_conn(|conn| {
        let groups = conn
            .prepare("SELECT group_name FROM sync_held ORDER BY sender_seq")?
            .query_map([], |row| row.get(0))?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(groups)
    })
    .expect("held rows read")
}

#[test]
fn adding_a_subdeck_records_its_parent_in_the_create_commit() {
    let db = test_db();
    let fixture = enrolled_deck(&db);
    raise_decks(&db);

    let child = add_deck_under(&db, &fixture, "Verbs", Some(&fixture.deck));

    let entries = outbox(&db);
    let groups: Vec<_> = entries.iter().map(|entry| entry.envelope.header.group).collect();
    assert_eq!(
        groups,
        [
            Some(Group::Create),
            Some(Group::Algorithm),
            Some(Group::Template),
            Some(Group::Parent)
        ]
    );
    assert!(entries
        .iter()
        .all(|entry| entry.envelope.header.commit_id == entries[0].envelope.header.commit_id));
    let parent = &entries[3];
    assert_eq!(parent.envelope.header.id, child);
    assert_eq!(parent.envelope.header.parent, None, "a deck's parent is no ancestry");
    assert_eq!(parent.envelope.header.refs, Default::default(), "and no ref");
    assert_eq!(
        parent.payload,
        Payload::DeckParent(DeckParent {
            parent_id: Some(fixture.deck.clone()),
            updated_at: None,
        })
    );
}

#[test]
fn adding_a_subdeck_before_the_space_writes_parents_keeps_the_parent_waiting() {
    let db = test_db();
    let fixture = enrolled_deck(&db);

    add_deck_under(&db, &fixture, "Verbs", Some(&fixture.deck));

    let groups: Vec<_> = outbox(&db).iter().map(|entry| entry.envelope.header.group).collect();
    assert_eq!(
        groups,
        [Some(Group::Create), Some(Group::Algorithm), Some(Group::Template)]
    );
    assert_eq!(held_groups(&db), ["parent"]);
}

#[test]
fn moving_a_deck_records_only_its_parent_and_only_when_it_changed() {
    // (parent before, parent the save names (`None` leaves it out), groups recorded)
    type Move = (Option<&'static str>, Option<Option<&'static str>>, Vec<Group>);
    let cases: [Move; 5] = [
        (None, Some(Some("other")), vec![Group::Parent]),
        (Some("other"), Some(Some("deck")), vec![Group::Parent]),
        (Some("other"), Some(None), vec![Group::Parent]),
        (Some("other"), Some(Some("other")), vec![]),
        (Some("other"), None, vec![]),
    ];

    for (before, save, expected) in cases {
        let db = test_db();
        let fixture = enrolled_deck(&db);
        raise_decks(&db);
        let other = add_deck_under(&db, &fixture, "Other", None);
        let name = |name: &str| {
            if name == "other" {
                other.clone()
            } else {
                fixture.deck.clone()
            }
        };
        let moved = add_deck_under(&db, &fixture, "Verbs", before.map(&name).as_deref());
        // WHY: pushed, so a move's write does not replace the create commit's pending parent.
        FakeSpace::default().push(&db);

        decks::update_deck(
            &db,
            UpdateDeckData {
                id: moved,
                values: UpdateDeckValues {
                    title: "Verbs".to_string(),
                    algorithm_id: fixture.algorithm.clone(),
                    template_id: fixture.template.clone(),
                    notes: None,
                    description: None,
                    parent_id: save.map(|parent| parent.map(&name)),
                },
            },
        )
        .expect("the deck updates");

        let entries = outbox(&db);
        let groups: Vec<_> = entries.iter().filter_map(|entry| entry.envelope.header.group).collect();
        assert_eq!(groups, expected, "{before:?} → {save:?}");
        if let Some(entry) = entries.first() {
            let Payload::DeckParent(parent) = &entry.payload else {
                panic!("a move records a parent");
            };
            assert_eq!(parent.parent_id, save.flatten().map(name));
            assert!(parent.updated_at.is_some(), "a move is an edit");
        }
    }
}

#[test]
fn moving_a_deck_out_of_a_stored_cycle_records_the_roots_parent_in_the_same_commit() {
    let db = test_db();
    let fixture = enrolled_deck(&db);
    raise_decks(&db);
    let root = add_deck_under(&db, &fixture, "Romance", None);
    let moved = add_deck_under(&db, &fixture, "Spanish", None);
    FakeSpace::default().push(&db);
    // A cycle as two devices' moves leave it; `root` has the smaller id, so it reads as the root.
    db.with_conn(|conn| {
        conn.execute(
            "UPDATE decks SET parent_id = ?2 WHERE id = ?1",
            rusqlite::params![root, moved],
        )?;
        conn.execute(
            "UPDATE decks SET parent_id = ?2 WHERE id = ?1",
            rusqlite::params![moved, root],
        )?;
        Ok(())
    })
    .expect("the cycle is stored");

    decks::update_deck(
        &db,
        UpdateDeckData {
            id: moved.clone(),
            values: UpdateDeckValues {
                title: "Spanish".to_string(),
                algorithm_id: fixture.algorithm.clone(),
                template_id: fixture.template.clone(),
                notes: None,
                description: None,
                parent_id: Some(None),
            },
        },
    )
    .expect("the deck moves");

    let entries = outbox(&db);
    let parents: Vec<_> = entries
        .iter()
        .map(|entry| {
            let Payload::DeckParent(parent) = &entry.payload else {
                panic!("a move records only parents");
            };
            (entry.envelope.header.id.clone(), parent.parent_id.clone())
        })
        .collect();
    assert_eq!(parents, [(moved, None), (root, None)]);
    assert_eq!(
        entries[0].envelope.header.commit_id, entries[1].envelope.header.commit_id,
        "one commit"
    );
}

#[test]
fn deleting_a_deck_with_cards_records_one_tombstone_and_drops_the_cards_stamps() {
    let db = test_db();
    let fixture = enrolled_deck(&db);
    let card = add_card(&db, &fixture.deck, &fixture.template, "hola");
    insert_review_row(&db, &card, 2, 0, 1_727_000_000_000);
    let before = outbox(&db).len();

    decks::delete_deck(
        &db,
        DeleteDeckData {
            id: fixture.deck.clone(),
        },
    )
    .unwrap();

    let entries = outbox(&db);
    assert_eq!(entries.len(), before + 1);
    let tombstone = &entries[before];
    assert_eq!(tombstone.envelope.header.id, fixture.deck);
    assert_eq!(
        tombstone.payload,
        Payload::Delete {
            kind: Kind::Decks,
            delete: Delete { successor: None },
        }
    );
    assert_eq!(count(&db, "SELECT COUNT(*) FROM sync_stamps WHERE kind = 'cards'"), 0);
}

#[test]
fn a_deleted_decks_writes_that_wait_for_a_schema_go_with_it() {
    type Remove = fn(&Database, &str);
    let cases: [(&str, Remove); 2] = [
        ("a local delete", |db, deck| {
            decks::delete_deck(db, DeleteDeckData { id: deck.to_string() }).expect("the deck deletes");
        }),
        ("a remote tombstone", |db, deck| {
            let writer = Uuid::now_v7();
            let delete = Payload::Delete {
                kind: Kind::Decks,
                delete: Delete { successor: None },
            };
            let tombstone = sealed(deck, None, stamp(writer, 4_000_000_000_000), &delete);
            apply(db, &hot_page(writer, vec![tombstone], 1)).expect("the tombstone applies");
        }),
    ];

    for (name, remove) in cases {
        let db = test_db();
        let fixture = enrolled_deck(&db);
        let deck = add_deck_under(&db, &fixture, "Verbs", Some(&fixture.deck));
        let entry = add_entry(&db, &deck, &fixture.template, "hablar");
        let other = add_entry(&db, &fixture.deck, &fixture.template, "hola");
        update_entries_tags(
            &db,
            UpdateEntriesTagsData {
                ids: vec![entry, other],
                add: vec!["verbs".to_string()],
                remove: Vec::new(),
            },
        )
        .expect("the entries are tagged");
        assert_eq!(held_groups(&db), ["parent", "tags", "tags"], "{name}");

        remove(&db, &deck);

        assert_eq!(held_groups(&db), ["tags"], "{name}: the other deck's entry still waits");
    }
}

#[test]
fn deleting_a_deck_with_subdecks_records_one_tombstone_per_deck_in_one_commit() {
    let db = test_db();
    let fixture = enrolled_deck(&db);
    raise_decks(&db);
    let child = add_deck_under(&db, &fixture, "Verbs", Some(&fixture.deck));
    let grandchild = add_deck_under(&db, &fixture, "Irregular", Some(&child));
    let other = add_deck_under(&db, &fixture, "Other", None);
    FakeSpace::default().push(&db);

    decks::delete_deck(
        &db,
        DeleteDeckData {
            id: fixture.deck.clone(),
        },
    )
    .unwrap();

    let entries = outbox(&db);
    let mut ids: Vec<_> = entries.iter().map(|entry| entry.envelope.header.id.clone()).collect();
    ids.sort();
    let mut expected = vec![fixture.deck.clone(), child, grandchild];
    expected.sort();
    assert_eq!(ids, expected);
    assert!(
        entries.iter().all(|entry| entry.envelope.header.group.is_none()),
        "each is a tombstone"
    );
    assert!(entries
        .iter()
        .all(|entry| entry.envelope.header.commit_id == entries[0].envelope.header.commit_id));
    assert!(
        decks::get_deck(&db, &other).unwrap().is_some(),
        "a deck outside the subtree stays"
    );
}

#[test]
fn moving_a_deck_with_many_cards_to_another_algorithm_writes_a_cohort_per_thousand_cards_in_one_transaction() {
    // WHY: one cohort past 5,000 envelopes is refused and fails the save (PROTOCOL.md, Cohorts).
    let db = test_db();
    let found = add_algorithm_with_weights(&db, "Found", FOUND_WEIGHTS);
    let DeckFixture { template, deck, .. } = enrolled_deck(&db);
    let graded_at = [1_767_261_600_000, 1_767_261_600_000 + 3 * 86_400_000];
    for _ in 0..2_001 {
        add_graded_card(&db, &deck, &template, &graded_at, true);
    }
    let first = outbox(&db).len();
    let values = UpdateDeckValues {
        title: "Spanish".to_string(),
        algorithm_id: found,
        template_id: template,
        notes: None,
        description: None,
        parent_id: None,
    };

    decks::update_deck(&db, UpdateDeckData { id: deck, values }).unwrap();

    let entries = &outbox(&db)[first..];
    assert_eq!(
        cohort_sizes(entries),
        [1_001, 1_000, 1],
        "the algorithm pointer rides with the first thousand cards"
    );
    let targets: Vec<_> = entries[..2]
        .iter()
        .map(|entry| (entry.envelope.header.kind, entry.envelope.header.group))
        .collect();
    assert_eq!(
        targets,
        vec![
            (Kind::Decks, Some(Group::Algorithm)),
            (Kind::Cards, Some(Group::Scheduling)),
        ]
    );
}

/// Points the studied deck at a new preset with the same weights.
fn move_to_same_weights(db: &Database, studied: &StudiedDeck) {
    let twin = clone_algorithm(
        db,
        CloneAlgorithmData {
            title: "Twin".to_string(),
            source_id: studied.algorithm.clone(),
        },
    )
    .expect("algorithm clones");
    let values = UpdateDeckValues {
        title: "Studied".to_string(),
        algorithm_id: twin.id,
        template_id: studied.template.clone(),
        notes: None,
        description: None,
        parent_id: None,
    };
    let id = studied.deck.clone();
    decks::update_deck(db, UpdateDeckData { id, values }).expect("deck saves");
}

#[test]
fn moving_a_deck_to_a_preset_with_the_same_weights_captures_no_card() {
    let db = replica();
    let studied = add_studied_deck(&db);
    FakeSpace::default().push(&db);

    move_to_same_weights(&db, &studied);

    let kinds: Vec<_> = outbox(&db).iter().map(|entry| entry.envelope.header.kind).collect();
    assert!(!studied.cards.is_empty());
    assert_eq!(kinds, [Kind::Algorithms, Kind::AlgorithmRevisions, Kind::Decks]);
}

#[test]
fn a_grade_made_elsewhere_before_a_deck_moves_to_the_same_weights_survives_on_both_devices() {
    let (desktop, phone) = (replica(), replica());
    let studied = add_studied_deck(&desktop);
    let mut space = FakeSpace::default();
    space.push(&desktop);
    space.pull(&phone);

    let card = &studied.cards[0];
    grade_card(&phone, card, 3, 1_775_000_000_000, [40.0, 90.0, 3.0]);
    let graded = get_card(&phone, card).unwrap().unwrap();
    move_to_same_weights(&desktop, &studied);
    space.push(&phone);
    space.push(&desktop);
    space.pull(&desktop);
    space.pull(&phone);

    for db in [&desktop, &phone] {
        let stored = get_card(db, card).unwrap().unwrap();
        assert_eq!(
            (stored.reps, stored.due_at, stored.stability),
            (graded.reps, graded.due_at, graded.stability)
        );
    }
}
