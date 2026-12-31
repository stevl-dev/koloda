use std::collections::BTreeMap;

use koloda::domain::cards::{CardDueDate, ResetCardProgressData, ResetCardsProgressData, SetCardsDueDateData};
use koloda::domain::decks::DeleteDeckData;
use koloda::domain::entries::{DeleteEntriesData, InsertEntryData, UpdateEntryData, UpdateEntryValues};
use koloda::domain::templates::{TemplateLayout, TemplateLayoutItem, UpdateTemplateData, UpdateTemplateValues};
use koloda::repo::sync::capture::Capture;
use koloda::repo::sync::outbox::note_write_schemas;
use koloda::repo::sync::SpaceRole;
use koloda::repo::{cards, decks, entries, templates};
use koloda_sync_proto::envelope::Refs;
use koloda_sync_proto::payload::{CardScheduling, Delete, Payload, Review};
use koloda_sync_proto::registry::Kind;
use koloda_sync_proto::transport::MAX_PUSH_ITEMS;

use crate::common::fixtures::{
    add_algorithm, add_card, add_deck, add_reverse_template, add_template, card_entry_id, entry_card_ids,
    insert_card_row, insert_review_row, set_card_scheduling,
};
use crate::common::sync::{cohort_sizes, count, enroll, enroll_as, enrolled_deck, outbox, replica, FakeSpace};
use crate::common::{card_content, test_db, FIRST_LAYOUT_ID, SECOND_LAYOUT_ID};

const ATTACHMENT: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

fn insert_data(deck: &str, template: &str, front: &str, back: &str) -> InsertEntryData {
    InsertEntryData {
        deck_id: deck.to_string(),
        template_id: template.to_string(),
        content: card_content(front, back),
        source_id: None,
        tags: None,
    }
}

fn blank_scheduling() -> CardScheduling {
    CardScheduling {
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
    }
}

/// A deck on a two-layout template, enrolled with an empty outbox.
fn enrolled_reverse_deck(db: &koloda::app::db::Database) -> (String, String) {
    let algorithm = crate::common::fixtures::add_algorithm(db, "FSRS");
    let template = add_reverse_template(db, "Reverse");
    let deck = crate::common::fixtures::add_deck(db, &algorithm, &template, "Spanish");
    enroll(db);
    (deck, template)
}

#[test]
fn adding_an_entry_records_its_create_and_its_cards_creates_in_one_commit() {
    let db = test_db();
    let (deck, template) = enrolled_reverse_deck(&db);

    let front = format!("![cat](attachment:{ATTACHMENT})");
    let entry = entries::add_entry(&db, insert_data(&deck, &template, &front, "back")).unwrap();
    let card_ids = entry_card_ids(&db, &entry.id);

    let rows = outbox(&db);
    assert_eq!(rows.len(), 3, "the entry, then a card per layout");
    let header = &rows[0].envelope.header;
    assert_eq!((header.kind, header.id.as_str()), (Kind::Entries, entry.id.as_str()));
    assert_eq!(header.parent.as_deref(), Some(deck.as_str()));
    assert_eq!(
        header.refs,
        Refs {
            algorithm_id: None,
            template_id: Some(template.clone()),
            attachment_ids: vec![ATTACHMENT.to_string()],
        }
    );
    let stored_content = db
        .with_conn(|conn| {
            Ok(
                conn.query_row("SELECT content FROM entries WHERE id = ?1", [&entry.id], |row| {
                    row.get::<_, String>(0)
                })?,
            )
        })
        .unwrap();
    let Payload::EntryCreate(create) = &rows[0].payload else {
        panic!("expected an entry create, got {:?}", rows[0].payload);
    };
    assert_eq!(
        create.content, stored_content,
        "the payload carries the stored JSON text"
    );
    assert_eq!(create.created_at, entry.created_at);

    for (row, (card_id, layout)) in rows[1..]
        .iter()
        .zip(card_ids.iter().zip([FIRST_LAYOUT_ID, SECOND_LAYOUT_ID]))
    {
        let header = &row.envelope.header;
        assert_eq!((header.kind, &header.id), (Kind::Cards, card_id));
        assert_eq!(header.parent.as_deref(), Some(entry.id.as_str()));
        assert_eq!(header.refs, Refs::default(), "a card names no referent");
        assert_eq!(header.commit_id, rows[0].envelope.header.commit_id, "one commit");
        let Payload::CardCreate(create) = &row.payload else {
            panic!("expected a card create, got {:?}", row.payload);
        };
        assert_eq!(
            (create.entry_id.as_str(), create.layout_id.as_str()),
            (entry.id.as_str(), layout)
        );
        assert_eq!(create.scheduling, blank_scheduling());
    }
}

#[test]
fn editing_an_entry_records_content_and_new_cards_only_when_it_changed() {
    let db = test_db();
    let (deck, template) = enrolled_reverse_deck(&db);
    let entry = entries::add_entry(&db, insert_data(&deck, &template, "hola", "")).unwrap();
    assert_eq!(outbox(&db).len(), 2, "the entry and its one card");

    let edit = |back: &str| {
        entries::update_entry(
            &db,
            UpdateEntryData {
                id: entry.id.clone(),
                values: UpdateEntryValues {
                    content: card_content("hola", back),
                    tags: None,
                },
            },
        )
        .unwrap()
    };

    let edited = edit("hello");
    let rows = outbox(&db);
    assert_eq!(rows.len(), 4);
    assert_eq!(rows[2].envelope.header.parent.as_deref(), Some(deck.as_str()));
    let Payload::EntryContent(content) = &rows[2].payload else {
        panic!("expected entry content, got {:?}", rows[2].payload);
    };
    assert_eq!(content.updated_at, edited.updated_at);
    let Payload::CardCreate(create) = &rows[3].payload else {
        panic!("expected the new card's create, got {:?}", rows[3].payload);
    };
    assert_eq!(create.layout_id, SECOND_LAYOUT_ID);
    assert_eq!(rows[2].envelope.header.commit_id, rows[3].envelope.header.commit_id);

    edit("hello");
    assert_eq!(outbox(&db).len(), 4, "a save that changes nothing records nothing");
}

#[test]
fn deleting_entries_records_one_tombstone_per_entry_under_its_deck() {
    let db = test_db();
    let (deck, template) = enrolled_reverse_deck(&db);
    let ids: Vec<String> = ["a", "b", "c"]
        .into_iter()
        .map(|front| {
            entries::add_entry(&db, insert_data(&deck, &template, front, "back"))
                .unwrap()
                .id
        })
        .collect();

    entries::delete_entries(
        &db,
        DeleteEntriesData {
            ids: vec![ids[0].clone()],
        },
    )
    .unwrap();
    entries::delete_entries(
        &db,
        DeleteEntriesData {
            ids: vec![ids[1].clone(), ids[2].clone()],
        },
    )
    .unwrap();

    let tombstones: Vec<_> = outbox(&db)
        .into_iter()
        .filter(|row| row.envelope.header.group.is_none())
        .collect();
    assert_eq!(
        tombstones
            .iter()
            .map(|row| row.envelope.header.id.clone())
            .collect::<Vec<_>>(),
        ids,
        "an entry's tombstone fences its cards, so they get none"
    );
    for row in &tombstones {
        assert_eq!(row.envelope.header.parent.as_deref(), Some(deck.as_str()));
        assert_eq!(
            row.payload,
            Payload::Delete {
                kind: Kind::Entries,
                delete: Delete { successor: None },
            }
        );
    }
    assert_eq!(
        tombstones[1].envelope.header.commit_id, tombstones[2].envelope.header.commit_id,
        "a batch delete is one commit"
    );
    assert_eq!(
        count(
            &db,
            "SELECT COUNT(*) FROM sync_stamps WHERE kind IN ('entries', 'cards')"
        ),
        0
    );
    assert_eq!(
        count(
            &db,
            "SELECT COUNT(*) FROM sync_origins WHERE kind IN ('entries', 'cards')"
        ),
        0
    );
}

#[test]
fn deleting_many_entries_writes_a_cohort_per_thousand_in_one_transaction() {
    let db = test_db();
    let fixture = enrolled_deck(&db);
    let ids: Vec<String> = (0..2_500)
        .map(|_| insert_card_row(&db, &fixture.deck, &fixture.template, 2, None, 1_727_000_000_000))
        .collect();
    for id in [&ids[0], &ids[1_500], &ids[2_499]] {
        insert_review_row(&db, id, 2, 0, 1_727_000_000_000);
    }

    // WHY: `insert_card_row` gives each card an entry of its own id.
    entries::delete_entries(&db, DeleteEntriesData { ids: ids.clone() }).unwrap();

    let entries = outbox(&db);
    assert_eq!(
        entries
            .iter()
            .map(|entry| entry.envelope.header.id.clone())
            .collect::<Vec<_>>(),
        ids,
        "one tombstone per entry, in selection order"
    );
    let mut cohorts: Vec<((_, _), usize)> = Vec::new();
    for header in entries.iter().map(|entry| &entry.envelope.header) {
        let cohort = (header.commit_id, header.stamp);
        match cohorts.last_mut() {
            Some((last, size)) if *last == cohort => *size += 1,
            _ => cohorts.push((cohort, 1)),
        }
    }
    assert_eq!(
        cohorts.iter().map(|(_, size)| *size).collect::<Vec<_>>(),
        [1_000, 1_000, 500]
    );
    assert!(
        cohorts.windows(2).all(|pair| pair[0].0 .1 < pair[1].0 .1),
        "each cohort has its own stamp"
    );
    assert_eq!(count(&db, "SELECT COUNT(*) FROM sync_cohorts"), 3);
    assert_eq!(count(&db, "SELECT COUNT(*) FROM entries"), 0);
    assert_eq!(count(&db, "SELECT COUNT(*) FROM cards"), 0);
    assert_eq!(count(&db, "SELECT COUNT(*) FROM reviews"), 0);
}

#[test]
fn resetting_many_cards_writes_a_cohort_per_thousand_cards_in_one_transaction() {
    let db = test_db();
    let fixture = enrolled_deck(&db);
    let graded: Vec<String> = (0..2_500)
        .map(|_| insert_card_row(&db, &fixture.deck, &fixture.template, 2, None, 1_727_000_000_000))
        .collect();
    let untouched = insert_card_row(&db, &fixture.deck, &fixture.template, 0, None, 1_727_000_000_000);
    insert_review_row(&db, &graded[1_500], 2, 0, 1_727_000_000_000);
    let before = outbox(&db).len();

    let mut ids = graded.clone();
    ids.insert(1_000, untouched);
    cards::reset_cards_progress(&db, ResetCardsProgressData { ids }).unwrap();

    let entries = outbox(&db).split_off(before);
    assert_eq!(
        entries.len(),
        5_000,
        "a reset and a blank scheduling per graded card, none for the New one"
    );
    for (pair, id) in entries.chunks(2).zip(&graded) {
        let [reset, scheduling] = [&pair[0], &pair[1]];
        assert_eq!(&reset.envelope.header.id, id, "the graded cards in selection order");
        assert_eq!(&scheduling.envelope.header.id, id);
        assert!(matches!(reset.payload, Payload::CardReset(_)));
        assert_eq!(scheduling.payload, Payload::CardScheduling(blank_scheduling()));
        assert_eq!(reset.envelope.header.stamp, scheduling.envelope.header.stamp);
        assert_eq!(reset.envelope.header.commit_id, scheduling.envelope.header.commit_id);
    }
    let mut cohorts: Vec<((_, _), usize)> = Vec::new();
    for header in entries.iter().map(|entry| &entry.envelope.header) {
        let cohort = (header.commit_id, header.stamp);
        match cohorts.last_mut() {
            Some((last, size)) if *last == cohort => *size += 1,
            _ => cohorts.push((cohort, 1)),
        }
    }
    assert_eq!(
        cohorts.iter().map(|(_, size)| *size).collect::<Vec<_>>(),
        [2_000, 2_000, 1_000]
    );
    assert_eq!(count(&db, "SELECT COUNT(*) FROM reviews"), 0);
}

#[test]
fn resetting_many_tagged_cards_before_backfill_reaches_them_keeps_each_cohort_inside_one_push() {
    let db = test_db();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let data = (0..1_000)
        .map(|index| InsertEntryData {
            tags: Some(vec!["verbs".to_string()]),
            ..insert_data(&deck, &template, &format!("card {index}"), "back")
        })
        .collect();
    entries::add_entries(&db, data).unwrap();
    let ids: Vec<String> = db
        .with_conn(|conn| {
            conn.execute("UPDATE cards SET state = 2, reps = 3", [])?;
            Ok(conn
                .prepare("SELECT id FROM cards ORDER BY id")?
                .query_map([], |row| row.get(0))?
                .collect::<Result<_, _>>()?)
        })
        .unwrap();
    enroll_as(&db, SpaceRole::Creator);
    // The space writes `entries` at 2, as one this app creates does, so each card brings its entry's tags along.
    note_write_schemas(&db, &BTreeMap::from([("entries".to_string(), 2)])).unwrap();

    cards::reset_cards_progress(&db, ResetCardsProgressData { ids: ids.clone() }).unwrap();

    let entries = outbox(&db);
    assert!(
        entries.len() > MAX_PUSH_ITEMS,
        "the reset brings more than one push holds"
    );
    // The engine puts whole cohorts into batches of 2,000 envelopes; one card may end past that.
    let sizes = cohort_sizes(&entries);
    assert!(sizes.iter().all(|size| *size < 2_010), "{sizes:?}");
    for id in &ids {
        let commits: Vec<_> = entries
            .iter()
            .filter(|entry| {
                &entry.envelope.header.id == id
                    && matches!(entry.payload, Payload::CardReset(_) | Payload::CardScheduling(_))
            })
            .map(|entry| entry.envelope.header.commit_id)
            .collect();
        assert!(
            matches!(commits[..], [reset, scheduling] if reset == scheduling),
            "a card's reset and its blank scheduling share a cohort"
        );
    }
}

#[test]
fn resetting_progress_records_reset_and_blank_scheduling_at_one_stamp() {
    let db = test_db();
    let fixture = enrolled_deck(&db);
    let card_id = add_card(&db, &fixture.deck, &fixture.template, "hola");
    set_card_scheduling(&db, &card_id, 2, 12.5, 4);
    insert_review_row(&db, &card_id, 2, 0, 1_727_000_000_000);
    let review_id = db
        .with_conn(|conn| Ok(conn.query_row("SELECT id FROM reviews", [], |row| row.get::<_, String>(0))?))
        .unwrap();
    db.with_transaction(|tx| {
        Capture::begin(tx)?.write(
            &review_id,
            None,
            &Payload::Review(Review {
                card_id: card_id.clone(),
                rating: 3,
                state: 2,
                due_at: 1_900_000_000_000,
                last_reviewed_at: None,
                reviewed_at: 1_900_000_000_000,
                stability: 1.0,
                stability_fast: 0.0,
                difficulty: 5.0,
                scheduled_days: 0.0,
                learning_steps: 0,
                time: 10,
                is_ignored: false,
                created_at: 1_727_000_000_000,
            }),
        )
    })
    .unwrap();

    cards::reset_card_progress(&db, ResetCardProgressData { id: card_id.clone() }).unwrap();

    let entries = outbox(&db);
    let [reset, scheduling] = [&entries[entries.len() - 2], &entries[entries.len() - 1]];
    assert!(matches!(reset.payload, Payload::CardReset(_)));
    assert_eq!(scheduling.payload, Payload::CardScheduling(blank_scheduling()));
    assert_eq!(reset.envelope.header.stamp, scheduling.envelope.header.stamp);
    assert_eq!(reset.envelope.header.commit_id, scheduling.envelope.header.commit_id);
    assert_eq!(
        reset.envelope.header.parent.as_deref(),
        Some(card_entry_id(&db, &card_id).as_str()),
        "a card's parent is its entry"
    );
    assert_eq!(
        count(&db, "SELECT COUNT(*) FROM sync_origins WHERE kind = 'reviews'"),
        0,
        "the reset's deleted reviews leave no origins behind"
    );
}

/// Each card of deck `deck` on `db` as `(id, entry, layout, content)`, in id order.
fn card_rows(db: &koloda::app::db::Database, deck: &str) -> Vec<(String, String, String, String)> {
    cards::get_cards(db, deck, false)
        .expect("cards read")
        .into_iter()
        .map(|card| {
            let mut texts: Vec<String> = card.content.values().map(|field| field.text.clone()).collect();
            texts.sort();
            (card.id, card.entry_id, card.layout_id, texts.join("|"))
        })
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .collect()
}

#[test]
fn an_entry_its_cards_an_edit_and_a_deck_delete_reach_the_other_replica() {
    let (a, b) = (replica(), replica());
    let algorithm = add_algorithm(&a, "FSRS");
    let template = add_reverse_template(&a, "Reverse");
    let deck = add_deck(&a, &algorithm, &template, "Spanish");
    let entry = entries::add_entry(&a, insert_data(&deck, &template, "hola", ""))
        .expect("entry adds")
        .id;
    let mut space = FakeSpace::default();
    space.push(&a);
    space.pull(&b);

    assert_eq!(
        card_rows(&b, &deck),
        card_rows(&a, &deck),
        "B holds A's entry and its one card"
    );
    assert_eq!(
        entry_card_ids(&b, &entry).len(),
        1,
        "the empty back makes no second card"
    );

    entries::update_entry(
        &b,
        UpdateEntryData {
            id: entry.clone(),
            values: UpdateEntryValues {
                content: card_content("hola", "hello"),
                tags: None,
            },
        },
    )
    .expect("B fills the back");
    space.push(&b);
    space.pull(&a);

    let rows = card_rows(&a, &deck);
    assert_eq!(rows, card_rows(&b, &deck), "A takes B's edit and the card it made");
    let layouts: std::collections::BTreeSet<&str> = rows.iter().map(|row| row.2.as_str()).collect();
    assert_eq!(
        layouts,
        [FIRST_LAYOUT_ID, SECOND_LAYOUT_ID].into_iter().collect(),
        "one card per layout"
    );
    assert!(rows.iter().all(|row| row.1 == entry), "both cards hang under the entry");

    decks::delete_deck(&a, DeleteDeckData { id: deck.clone() }).expect("A deletes the deck");
    space.push(&a);
    space.pull(&b);

    for (name, db) in [("A", &a), ("B", &b)] {
        assert_eq!(count(db, "SELECT COUNT(*) FROM entries"), 0, "{name}");
        assert_eq!(count(db, "SELECT COUNT(*) FROM cards"), 0, "{name}");
        assert_eq!(
            count(
                db,
                "SELECT COUNT(*) FROM sync_outbox WHERE kind IN ('entries', 'cards')"
            ),
            0,
            "{name}: nothing of the deck waits to go out"
        );
    }
}

#[test]
fn the_cards_a_template_save_creates_reach_the_other_replica() {
    let (a, b) = (replica(), replica());
    let algorithm = add_algorithm(&a, "FSRS");
    let template = add_template(&a, "Basic");
    let deck = add_deck(&a, &algorithm, &template, "Spanish");
    for (front, back) in [("hola", "hello"), ("adiós", "goodbye"), ("sí", "")] {
        entries::add_entry(&a, insert_data(&deck, &template, front, back)).expect("entry adds");
    }
    let mut space = FakeSpace::default();
    space.push(&a);
    space.pull(&b);

    let stored = templates::get_template(&a, &template)
        .expect("template query should succeed")
        .expect("template should exist");
    let mut content = stored.content.clone();
    content.layouts.push(TemplateLayout {
        id: SECOND_LAYOUT_ID.to_string(),
        title: "Card 2".to_string(),
        items: vec![
            TemplateLayoutItem {
                field: content.fields[1].id.clone(),
                operation: "display".to_string(),
            },
            TemplateLayoutItem {
                field: content.fields[0].id.clone(),
                operation: "type".to_string(),
            },
        ],
    });
    templates::update_template(
        &a,
        UpdateTemplateData {
            id: template.clone(),
            values: UpdateTemplateValues {
                title: stored.title,
                notes: None,
                content,
            },
        },
    )
    .expect("A adds a layout to the template in use");
    space.push(&a);
    space.pull(&b);

    let rows = card_rows(&b, &deck);
    assert_eq!(rows, card_rows(&a, &deck), "B holds the cards A's save created");
    assert_eq!(
        rows.iter().filter(|row| row.2 == SECOND_LAYOUT_ID).count(),
        2,
        "the new layout's card for each entry with a back"
    );
}

#[test]
fn a_template_save_that_creates_many_cards_writes_a_cohort_per_thousand_in_one_transaction() {
    let db = test_db();
    let fixture = enrolled_deck(&db);
    let entries: Vec<String> = (0..2_500)
        .map(|_| insert_card_row(&db, &fixture.deck, &fixture.template, 0, None, 1_727_000_000_000))
        .collect();
    let before = outbox(&db).len();
    let stored = templates::get_template(&db, &fixture.template)
        .expect("template query should succeed")
        .expect("template should exist");
    let mut content = stored.content.clone();
    content.layouts.push(TemplateLayout {
        id: SECOND_LAYOUT_ID.to_string(),
        title: "Card 2".to_string(),
        items: content.layouts[0].items.clone(),
    });

    templates::update_template(
        &db,
        UpdateTemplateData {
            id: fixture.template.clone(),
            values: UpdateTemplateValues {
                title: stored.title,
                notes: None,
                content,
            },
        },
    )
    .unwrap();

    let written = outbox(&db).split_off(before);
    assert!(
        matches!(written[0].payload, Payload::TemplateStructure(_)),
        "the template goes before its cards"
    );
    let cards = &written[1..];
    assert_eq!(
        cards
            .iter()
            .map(|entry| entry.envelope.header.parent.clone().expect("a card names its entry"))
            .collect::<Vec<_>>(),
        entries,
        "one card per entry, oldest entry first"
    );
    let mut cohorts: Vec<((_, _), usize)> = Vec::new();
    for header in written.iter().map(|entry| &entry.envelope.header) {
        let cohort = (header.commit_id, header.stamp);
        match cohorts.last_mut() {
            Some((last, size)) if *last == cohort => *size += 1,
            _ => cohorts.push((cohort, 1)),
        }
    }
    assert_eq!(
        cohorts.iter().map(|(_, size)| *size).collect::<Vec<_>>(),
        [1, 1_000, 1_000, 500]
    );
}

#[test]
fn setting_due_dates_publishes_each_cards_scheduling_and_review_in_one_commit() {
    let db = test_db();
    let fixture = enrolled_deck(&db);
    let graded: Vec<String> = (0..1_500)
        .map(|_| insert_card_row(&db, &fixture.deck, &fixture.template, 2, None, 1_727_000_000_000))
        .collect();
    let before = outbox(&db).len();

    let due_at = 1_900_000_000_000;
    let cards = graded.iter().map(|id| CardDueDate { id: id.clone(), due_at }).collect();
    cards::set_cards_due_date(&db, SetCardsDueDateData { cards }).unwrap();

    let entries = outbox(&db).split_off(before);
    assert_eq!(entries.len(), 3_000);
    for (pair, id) in entries.chunks(2).zip(&graded) {
        let [scheduling, review] = [&pair[0], &pair[1]];
        assert_eq!(&scheduling.envelope.header.id, id);
        assert!(
            matches!(&scheduling.payload, Payload::CardScheduling(sent) if sent.due_at == Some(due_at) && sent.state == 2)
        );
        assert!(matches!(
            &review.payload,
            Payload::Review(sent) if &sent.card_id == id && sent.rating == 0 && sent.is_ignored && sent.due_at == due_at
        ));
        assert_eq!(scheduling.envelope.header.stamp, review.envelope.header.stamp);
        assert_eq!(scheduling.envelope.header.commit_id, review.envelope.header.commit_id);
    }
    let commits: std::collections::HashSet<_> = entries.iter().map(|entry| entry.envelope.header.commit_id).collect();
    assert_eq!(commits.len(), 2, "a cohort per thousand cards");
}
