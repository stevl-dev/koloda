use koloda::app::db::Database;
use koloda::app::error::error_codes;
use koloda::domain::entries::{DeleteEntriesData, InsertEntryData};
use koloda::domain::settings::SettingsName;
use koloda::domain::templates::{
    CloneTemplateData, CountNewCardsData, DeleteTemplateData, InsertTemplateData, Template, TemplateContent,
    TemplateField, TemplateLayout, TemplateLayoutItem, UpdateTemplateData, UpdateTemplateValues,
};
use koloda::repo::{cards, entries, templates};

use crate::common::fixtures::{add_algorithm, add_card, add_deck, add_entry, add_template, entry_card_ids};
use crate::common::{
    card_content, invalid_learning_rows, learning_settings, simple_template_content, store_learning_row, test_db,
};

// Twin of the web `round-trips every template field through an update` case.
#[test]
fn update_template_round_trips_every_field() {
    let db = test_db();
    let template_id = add_template(&db, "Basic");
    let original = templates::get_template(&db, &template_id)
        .expect("template query should succeed")
        .expect("template should exist");
    let mut content = simple_template_content();
    content.fields[0].title = "Prompt".to_string();

    templates::update_template(
        &db,
        UpdateTemplateData {
            id: template_id.clone(),
            values: UpdateTemplateValues {
                title: "Renamed".to_string(),
                content: content.clone(),
                notes: Some("Template notes".to_string()),
            },
        },
    )
    .expect("template should be updated");
    let stored = templates::get_template(&db, &template_id)
        .expect("template query should succeed")
        .expect("template should exist");

    assert!(stored.updated_at.is_some(), "updated_at is stamped at update");
    assert_eq!(
        stored,
        Template {
            id: template_id,
            title: "Renamed".to_string(),
            content,
            is_locked: false,
            notes: Some("Template notes".to_string()),
            created_at: original.created_at,
            updated_at: stored.updated_at,
        }
    );
}

// Twin of the web `keeps the update time when a save changes nothing` template case.
#[test]
fn update_template_with_unchanged_values_keeps_the_update_time() {
    let db = test_db();
    let template_id = add_template(&db, "Basic");
    let template = templates::get_template(&db, &template_id)
        .expect("template query should succeed")
        .expect("template should exist");

    let updated = templates::update_template(
        &db,
        UpdateTemplateData {
            id: template_id,
            values: UpdateTemplateValues {
                title: template.title.clone(),
                content: template.content.clone(),
                notes: template.notes.clone(),
            },
        },
    )
    .expect("update should succeed");

    assert_eq!(
        updated, template,
        "a save with nothing changed leaves the template, update time included"
    );
}

fn is_locked(db: &Database, template_id: &str) -> bool {
    templates::get_template(db, template_id)
        .expect("template query should succeed")
        .expect("template should exist")
        .is_locked
}

// Twin of the web `unlocks a template when its last entry is deleted` case.
#[test]
fn deleting_the_last_entry_unlocks_the_template() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");
    let first = add_entry(&db, &deck_id, &template_id, "first");
    let second = add_entry(&db, &deck_id, &template_id, "second");

    entries::delete_entries(&db, DeleteEntriesData { ids: vec![first] }).expect("entry should be deleted");
    assert!(is_locked(&db, &template_id), "a remaining entry keeps the lock");

    entries::delete_entries(&db, DeleteEntriesData { ids: vec![second] }).expect("entry should be deleted");
    assert!(
        !is_locked(&db, &template_id),
        "deleting the last entry unlocks the template"
    );
}

// Twin of the web `clones fields and layout without notes or lock` case.
#[test]
fn clone_template_copies_fields_and_layout_without_notes_or_lock() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let source_id = add_template(&db, "Source");
    // Differs from `simple_template_content` in every part, so a dropped or defaulted column shows.
    let mut content = simple_template_content();
    content.fields[0].title = "Prompt".to_string();
    content.fields[0].field_type = "markdown".to_string();
    content.fields[0].is_required = false;
    content.layouts[0].title = "Forward".to_string();
    content.layouts[0].items.reverse();
    content.layouts[0].items[0].operation = "reveal".to_string();
    templates::update_template(
        &db,
        UpdateTemplateData {
            id: source_id.clone(),
            values: UpdateTemplateValues {
                title: "Source".to_string(),
                content: content.clone(),
                notes: Some("Source notes".to_string()),
            },
        },
    )
    .expect("template should be updated");
    let deck_id = add_deck(&db, &algorithm_id, &source_id, "Deck");
    let _ = add_card(&db, &deck_id, &source_id, "question");

    let clone = templates::clone_template(
        &db,
        CloneTemplateData {
            title: "Clone".to_string(),
            source_id: source_id.clone(),
        },
    )
    .expect("template should be cloned");

    assert_ne!(clone.id, source_id);
    assert_eq!(clone.title, "Clone");
    assert_eq!(clone.content, content);
    assert_eq!(clone.notes, None, "notes stay with the source");
    assert!(!clone.is_locked, "the source's cards do not lock the clone");
    assert!(is_locked(&db, &source_id));
}

// Twin of the web `rejects cloning when the source template is missing` case.
#[test]
fn clone_template_fails_with_not_found_when_the_source_is_missing() {
    let db = test_db();

    let err = templates::clone_template(
        &db,
        CloneTemplateData {
            title: "Clone".to_string(),
            source_id: "01900000-0000-7000-8000-0000000f423f".to_string(),
        },
    )
    .expect_err("cloning a missing template should fail");

    assert_eq!(err.code, error_codes::NOT_FOUND_TEMPLATES_CLONE_SOURCE);
}

// Twin of the web `rejects updating a missing template` case.
#[test]
fn update_template_fails_with_not_found_when_template_is_missing() {
    let db = test_db();

    let err = templates::update_template(
        &db,
        UpdateTemplateData {
            id: "01900000-0000-7000-8000-0000000f423f".to_string(),
            values: UpdateTemplateValues {
                title: "Renamed".to_string(),
                notes: None,
                content: simple_template_content(),
            },
        },
    )
    .expect_err("updating a missing template should fail");

    assert_eq!(err.code, error_codes::NOT_FOUND_TEMPLATES_UPDATE_TEMPLATE);
}

#[test]
fn delete_template_fails_when_a_deck_uses_the_template() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let _deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");

    let err = templates::delete_template(
        &db,
        DeleteTemplateData {
            id: template_id.clone(),
        },
    )
    .expect_err("template in use by deck should not delete");

    assert_eq!(err.code, error_codes::VALIDATION_TEMPLATES_DELETE_USED);
    assert!(
        templates::get_template(&db, &template_id)
            .expect("query should succeed")
            .is_some(),
        "template should remain"
    );
}

#[test]
fn delete_template_fails_when_template_is_locked_by_cards() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");
    let _ = add_card(&db, &deck_id, &template_id, "question");

    let err = templates::delete_template(
        &db,
        DeleteTemplateData {
            id: template_id.clone(),
        },
    )
    .expect_err("locked template delete should fail");

    assert_eq!(err.code, error_codes::VALIDATION_TEMPLATES_DELETE_LOCKED);
}

#[test]
fn delete_template_fails_while_it_is_the_learning_default() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let default_template_id = add_template(&db, "Default Basic");
    let _other_template_id = add_template(&db, "Other Basic");

    let mut learning = learning_settings(100, 20, 30, 50);
    learning["defaults"]["algorithm"] = algorithm_id.into();
    learning["defaults"]["template"] = default_template_id.clone().into();
    koloda::repo::settings::set_settings(&db, SettingsName::Learning, learning)
        .expect("learning settings should be set");

    let err = templates::delete_template(
        &db,
        DeleteTemplateData {
            id: default_template_id.clone(),
        },
    )
    .expect_err("deleting the learning-default template should fail");

    assert_eq!(err.code, error_codes::VALIDATION_TEMPLATES_DELETE_DEFAULT);
    assert!(
        templates::get_template(&db, &default_template_id)
            .expect("query should succeed")
            .is_some(),
        "default template should remain"
    );
}

// Twin of the web `fails closed when the stored learning settings row is invalid` case.
#[test]
fn delete_template_fails_closed_when_learning_settings_are_invalid() {
    for (case, row) in invalid_learning_rows() {
        let db = test_db();
        let template_id = add_template(&db, "Basic");
        let _other_template_id = add_template(&db, "Other Basic");
        store_learning_row(&db, &row);

        let err = templates::delete_template(
            &db,
            DeleteTemplateData {
                id: template_id.clone(),
            },
        )
        .expect_err(case);

        assert_eq!(err.code, error_codes::DB_GET, "{case}");
        assert!(
            templates::get_template(&db, &template_id)
                .expect("query should succeed")
                .is_some(),
            "template should remain after the failed delete when the learning row {case}"
        );
    }
}

#[test]
fn delete_template_succeeds_after_the_default_moves_elsewhere() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let former_default_id = add_template(&db, "Old Basic");
    let new_default_id = add_template(&db, "New Basic");

    let mut learning = learning_settings(100, 20, 30, 50);
    learning["defaults"]["algorithm"] = algorithm_id.into();
    learning["defaults"]["template"] = new_default_id.into();
    koloda::repo::settings::set_settings(&db, SettingsName::Learning, learning)
        .expect("learning settings should be set");

    templates::delete_template(
        &db,
        DeleteTemplateData {
            id: former_default_id.clone(),
        },
    )
    .expect("a former default should be deletable once the default moves elsewhere");

    assert!(
        templates::get_template(&db, &former_default_id)
            .expect("query should succeed")
            .is_none(),
        "former default template should be deleted"
    );
}

#[test]
fn update_template_locked_rejects_field_type_and_required_changes() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");
    let _ = add_card(&db, &deck_id, &template_id, "question");

    let original = templates::get_template(&db, &template_id)
        .expect("template query should succeed")
        .expect("template should exist");

    let mut changed_type_fields = original.content.fields.clone();
    changed_type_fields[0].field_type = "markdown".to_string();

    let changed_type_result = templates::update_template(
        &db,
        UpdateTemplateData {
            id: template_id.clone(),
            values: UpdateTemplateValues {
                title: "Basic renamed".to_string(),
                notes: None,
                content: TemplateContent {
                    fields: changed_type_fields,
                    layouts: original.content.layouts.clone(),
                },
            },
        },
    );
    assert!(
        changed_type_result.is_err(),
        "changing field type on locked template should fail"
    );
    assert_eq!(
        changed_type_result.expect_err("must fail").code,
        error_codes::VALIDATION_TEMPLATES_UPDATE_LOCKED
    );

    let mut changed_required_fields = original.content.fields.clone();
    changed_required_fields[0].is_required = !changed_required_fields[0].is_required;

    let changed_required_result = templates::update_template(
        &db,
        UpdateTemplateData {
            id: template_id.clone(),
            values: UpdateTemplateValues {
                title: "Basic renamed".to_string(),
                notes: None,
                content: TemplateContent {
                    fields: changed_required_fields,
                    layouts: original.content.layouts.clone(),
                },
            },
        },
    );
    assert!(
        changed_required_result.is_err(),
        "changing required flag on locked template should fail"
    );
    assert_eq!(
        changed_required_result.expect_err("must fail").code,
        error_codes::VALIDATION_TEMPLATES_UPDATE_LOCKED
    );
}

#[test]
fn update_template_locked_allows_title_change_and_adding_new_field() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");
    let _ = add_card(&db, &deck_id, &template_id, "question");

    let original = templates::get_template(&db, &template_id)
        .expect("template query should succeed")
        .expect("template should exist");

    let mut fields = original.content.fields.clone();
    fields.push(TemplateField {
        id: "01900000-0000-7000-8000-000000000003".to_string(),
        title: "Hint".to_string(),
        field_type: "text".to_string(),
        is_required: false,
    });
    let mut layouts = original.content.layouts.clone();
    layouts[0].items.push(TemplateLayoutItem {
        field: "01900000-0000-7000-8000-000000000003".to_string(),
        operation: "display".to_string(),
    });

    let updated = templates::update_template(
        &db,
        UpdateTemplateData {
            id: template_id.clone(),
            values: UpdateTemplateValues {
                title: "Basic v2".to_string(),
                notes: None,
                content: TemplateContent { fields, layouts },
            },
        },
    )
    .expect("locked template should allow title change and adding fields");

    assert_eq!(updated.title, "Basic v2");
    assert!(updated
        .content
        .fields
        .iter()
        .any(|f| f.id == "01900000-0000-7000-8000-000000000003"));
    assert!(updated.updated_at.is_some());
}

#[test]
fn update_template_locked_rejects_removing_existing_field() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");
    let _ = add_card(&db, &deck_id, &template_id, "question");

    let original = templates::get_template(&db, &template_id)
        .expect("template query should succeed")
        .expect("template should exist");

    let filtered_fields: Vec<TemplateField> = original
        .content
        .fields
        .clone()
        .into_iter()
        .filter(|f| f.id != "01900000-0000-7000-8000-000000000002")
        .collect();
    let mut filtered_layouts = original.content.layouts.clone();
    filtered_layouts[0]
        .items
        .retain(|item| item.field != "01900000-0000-7000-8000-000000000002");

    let result = templates::update_template(
        &db,
        UpdateTemplateData {
            id: template_id.clone(),
            values: UpdateTemplateValues {
                title: "Basic renamed".to_string(),
                notes: None,
                content: TemplateContent {
                    fields: filtered_fields,
                    layouts: filtered_layouts,
                },
            },
        },
    );

    assert!(
        result.is_err(),
        "removing an existing field on locked template should fail"
    );
    assert_eq!(
        result.expect_err("must fail").code,
        error_codes::VALIDATION_TEMPLATES_UPDATE_LOCKED
    );
}

// Twin of the web `rejects removing a layout from a locked template` case.
#[test]
fn update_template_locked_rejects_removing_a_layout() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let original = templates::get_template(&db, &template_id)
        .expect("template query should succeed")
        .expect("template should exist");
    let mut two_layouts = original.content.clone();
    two_layouts.layouts.push(TemplateLayout {
        id: "01900000-0000-7000-8000-0000000000a2".to_string(),
        title: "Card 2".to_string(),
        items: original.content.layouts[0].items.clone(),
    });
    let save = |content: TemplateContent| {
        templates::update_template(
            &db,
            UpdateTemplateData {
                id: template_id.clone(),
                values: UpdateTemplateValues {
                    title: "Basic".to_string(),
                    notes: None,
                    content,
                },
            },
        )
    };
    save(two_layouts.clone()).expect("an unlocked template takes a second layout");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");
    let _ = add_entry(&db, &deck_id, &template_id, "question");

    let mut one_layout = two_layouts;
    one_layout.layouts.pop();
    let error = save(one_layout).expect_err("a locked template keeps its layouts");

    assert_eq!(error.code, error_codes::VALIDATION_TEMPLATES_UPDATE_LOCKED);
}

// Twin of the web `stores layout titles trimmed` case.
#[test]
fn add_template_stores_layout_titles_trimmed() {
    let db = test_db();
    let mut content = simple_template_content();
    content.layouts[0].title = "  Forward  ".to_string();

    let template = templates::add_template(
        &db,
        InsertTemplateData {
            title: "Basic".to_string(),
            content,
        },
    )
    .expect("template should be added");

    assert_eq!(template.content.layouts[0].title, "Forward");
}

// Twin of the web `creates a new layout's card for each entry it shows something of` case.
#[test]
fn saving_a_locked_template_with_a_new_layout_creates_its_card_for_each_entry_it_shows_something_of() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");
    let with_back = add_entry(&db, &deck_id, &template_id, "question");
    let without_back = entries::add_entry(
        &db,
        InsertEntryData {
            deck_id: deck_id.clone(),
            template_id: template_id.clone(),
            content: card_content("bare", ""),
            source_id: None,
            tags: None,
        },
    )
    .expect("entry should be added")
    .id;
    let original = templates::get_template(&db, &template_id)
        .expect("template query should succeed")
        .expect("template should exist");
    let mut content = original.content.clone();
    let backward = TemplateLayout {
        id: "01900000-0000-7000-8000-0000000000a2".to_string(),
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
    };
    content.layouts.push(backward.clone());
    let count = |layouts: Vec<TemplateLayout>| {
        templates::count_new_cards(
            &db,
            CountNewCardsData {
                id: template_id.clone(),
                layouts,
            },
        )
        .expect("count should succeed")
    };
    assert_eq!(count(content.layouts.clone()), 1);

    templates::update_template(
        &db,
        UpdateTemplateData {
            id: template_id.clone(),
            values: UpdateTemplateValues {
                title: "Basic".to_string(),
                notes: None,
                content: content.clone(),
            },
        },
    )
    .expect("a locked template takes a new layout");

    let layouts_of = |entry_id: &str| -> Vec<String> {
        entry_card_ids(&db, entry_id)
            .iter()
            .map(|id| {
                cards::get_card(&db, id)
                    .expect("card query should succeed")
                    .expect("card should exist")
                    .layout_id
            })
            .collect()
    };
    assert_eq!(
        layouts_of(&with_back),
        vec![original.content.layouts[0].id.clone(), backward.id]
    );
    assert_eq!(layouts_of(&without_back), vec![original.content.layouts[0].id.clone()]);
    assert_eq!(count(content.layouts), 0);
}

// Twin of the web `creates no card when an unlocked template takes a new layout` case.
#[test]
fn saving_an_unlocked_template_with_a_new_layout_creates_no_card() {
    let db = test_db();
    let template_id = add_template(&db, "Basic");
    let mut content = simple_template_content();
    content.layouts.push(TemplateLayout {
        id: "01900000-0000-7000-8000-0000000000a2".to_string(),
        title: "Card 2".to_string(),
        items: content.layouts[0].items.clone(),
    });

    templates::update_template(
        &db,
        UpdateTemplateData {
            id: template_id.clone(),
            values: UpdateTemplateValues {
                title: "Basic".to_string(),
                notes: None,
                content,
            },
        },
    )
    .expect("an unlocked template takes a new layout");

    let template = templates::get_template(&db, &template_id)
        .expect("template query should succeed")
        .expect("template should exist");
    assert!(!template.is_locked);
}
