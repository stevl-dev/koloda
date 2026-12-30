//! Cards of a cloze layout (ENTRIES.md §Cards of an Entry).

use koloda::app::db::Database;
use koloda::domain::entries::{InsertEntryData, UpdateEntryData, UpdateEntryValues};
use koloda::domain::templates::{InsertTemplateData, TemplateContent};
use koloda::repo::{cards, entries, templates};

use crate::common::fixtures::{add_algorithm, add_deck, entry_card_ids};
use crate::common::sync::{count, seeded_replica, FakeSpace};
use crate::common::{card_content, simple_template_content, test_db};

/// The simple template with its first field as a cloze one.
fn cloze_template_content() -> TemplateContent {
    let mut content = simple_template_content();
    for item in content
        .layouts
        .iter_mut()
        .flat_map(|layout| layout.items.iter_mut().take(1))
    {
        item.operation = "cloze".to_string();
    }
    content
}

fn add_cloze_entry(db: &Database, text: &str) -> String {
    let algorithm_id = add_algorithm(db, "FSRS");
    let template_id = templates::add_template(
        db,
        InsertTemplateData {
            title: "Cloze".to_string(),
            content: cloze_template_content(),
        },
    )
    .expect("template should be created")
    .id;
    let deck_id = add_deck(db, &algorithm_id, &template_id, "Deck");
    entries::add_entry(
        db,
        InsertEntryData {
            deck_id,
            template_id,
            content: card_content(text, ""),
            source_id: None,
            tags: None,
        },
    )
    .expect("entry should be created")
    .id
}

fn set_text(db: &Database, entry_id: &str, text: &str) {
    entries::update_entry(
        db,
        UpdateEntryData {
            id: entry_id.to_string(),
            values: UpdateEntryValues {
                content: card_content(text, ""),
                tags: None,
            },
        },
    )
    .expect("entry should update");
}

fn cloze_numbers(db: &Database, entry_id: &str) -> Vec<u32> {
    entry_card_ids(db, entry_id)
        .iter()
        .map(|id| {
            cards::get_card(db, id)
                .expect("card should read")
                .expect("card should exist")
                .cloze_number
        })
        .collect()
}

#[test]
fn an_edit_adds_the_card_of_a_new_number_and_keeps_the_card_of_a_lost_one() {
    let db = test_db();
    let entry = add_cloze_entry(&db, "{{c3::c}} {{c1::a}}");
    assert_eq!(cloze_numbers(&db, &entry), [1, 3]);
    let before = entry_card_ids(&db, &entry);

    set_text(&db, &entry, "{{c2::b}} {{c3::c}}");

    // WHY: both writes can fall in one millisecond, so which card is older is not checked.
    let mut numbers = cloze_numbers(&db, &entry);
    numbers.sort_unstable();
    assert_eq!(numbers, [1, 2, 3]);
    let after = entry_card_ids(&db, &entry);
    assert!(before.iter().all(|id| after.contains(id)), "the first cards stay");
}

#[test]
fn two_devices_that_make_the_same_card_apart_end_with_one() {
    let (a, b) = (seeded_replica(), seeded_replica());
    let entry = add_cloze_entry(&a, "{{c1::a}}");
    let mut space = FakeSpace::default();
    space.push(&a);
    space.pull(&b);

    set_text(&a, &entry, "{{c1::a}} {{c2::b}}");
    set_text(&b, &entry, "{{c1::a}} {{c2::beta}}");
    space.push(&a);
    space.push(&b);
    space.pull(&a);
    space.pull(&b);

    assert_eq!(count(&a, "SELECT COUNT(*) FROM cards"), 2);
    assert_eq!(entry_card_ids(&a, &entry), entry_card_ids(&b, &entry));
}
