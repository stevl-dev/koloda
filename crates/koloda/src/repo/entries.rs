//! Entry SQL — mirrors `@koloda/db-sqlite` `lib/entries.ts`.
//!
//! An entry's writes make its cards: adding one creates a card for each layout that shows something, an edit creates
//! the cards of layouts that now show something and deletes none, and a delete takes the cards and their reviews
//! (ENTRIES.md). Each write captures the groups it changed. Validation lives in `domain/entries`.

use koloda_sync_proto::payload::{self as wire, InitialProductTs, Payload};
use koloda_sync_proto::registry::Kind;
use rusqlite::{params, params_from_iter, Connection, OptionalExtension};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use uuid::{Builder, Variant, Version};

use crate::app::db::{parse_json_column, Database};
use crate::app::error::{error_codes, throw_known_error, AppError};
use crate::app::utility::{get_current_timestamp, minted_uuidv7};
use crate::domain::entries::{
    entry_cards, template_content, AddEntriesItemError, AddEntriesItemResult, AddEntriesResponse, DeleteEntriesData,
    Entry, EntryCard, EntryContent, InsertEntryData, UpdateEntriesTagsData, UpdateEntryData,
};
use crate::domain::tags::{change_tags, library_tags, normalize_tags, respell_tags};
use crate::domain::templates::{Template, TemplateLayout};
use crate::repo::cards;
use crate::repo::decks::{get_deck, get_decks_by_ids};
use crate::repo::sync::capture::Capture;
use crate::repo::templates::{get_template, get_templates_by_ids};

const ENTRY_COLUMNS: &str = "id, deck_id, template_id, source_id, content, tags, created_at, updated_at";

fn get_entry_row(row: &rusqlite::Row<'_>) -> Result<Entry, rusqlite::Error> {
    let content_str: String = row.get(4)?;
    let content: EntryContent = parse_json_column(4, &content_str)?;
    let tags_str: String = row.get(5)?;
    let tags: Vec<String> = parse_json_column(5, &tags_str)?;

    Ok(Entry {
        id: row.get(0)?,
        deck_id: row.get(1)?,
        template_id: row.get(2)?,
        source_id: row.get(3)?,
        content,
        tags,
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
    })
}

pub fn get_entry(db: &Database, id: &str) -> Result<Option<Entry>, AppError> {
    throw_known_error(error_codes::DB_GET, || db.with_conn(|conn| select_entry(conn, id)))
}

pub(crate) fn select_entry(conn: &Connection, id: &str) -> Result<Option<Entry>, AppError> {
    conn.query_row(
        &format!("SELECT {ENTRY_COLUMNS} FROM entries WHERE id = ?1"),
        params![id],
        get_entry_row,
    )
    .optional()
    .map_err(AppError::from)
}

/// The library's tags (`library_tags`).
pub fn get_tags(db: &Database) -> Result<Vec<String>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| Ok(library_tags(select_tags(conn)?)))
    })
}

// INVARIANT: in entry order, so a tag's first spelling is its oldest entry's (`library_tags`). Twin of `selectTags`
// in `@koloda/db-sqlite` `lib/entries.ts`.
fn select_tags(conn: &Connection) -> Result<Vec<String>, AppError> {
    let tags = conn
        .prepare("SELECT t.value FROM entries e, json_each(e.tags) t ORDER BY e.id, t.key")?
        .query_map([], |row| row.get(0))?
        .collect::<Result<Vec<String>, _>>()?;
    Ok(tags)
}

/// Each library tag's spelling, keyed by its lower case, for `respell_tags`.
fn tag_spellings(conn: &Connection) -> Result<HashMap<String, String>, AppError> {
    let mut spellings = HashMap::new();
    respell_tags(select_tags(conn)?, &[], &mut spellings);
    Ok(spellings)
}

// INVARIANT: a create carries the stored row's current values, with `content` as the stored JSON text. A legacy
// `updated_at` cannot be attributed to a group, so it travels only as the create's floor
// (crates/koloda-sync-proto/PROTOCOL.md, `updated_at`). The tags are not the create's: an entry that has some writes
// them in the same commit, so they wait for `entries` schema 2 while the create goes out (PROTOCOL.md, Groups).
pub(crate) fn create_payloads(conn: &Connection, id: &str) -> Result<Vec<Payload>, AppError> {
    let (entry, content, tags): (Entry, String, String) = conn.query_row(
        &format!("SELECT {ENTRY_COLUMNS} FROM entries WHERE id = ?1"),
        params![id],
        |row| Ok((get_entry_row(row)?, row.get(4)?, row.get(5)?)),
    )?;

    let mut payloads = vec![Payload::EntryCreate(wire::EntryCreate {
        deck_id: entry.deck_id,
        template_id: entry.template_id,
        source_id: entry.source_id,
        content,
        created_at: entry.created_at,
        initial_product_ts: InitialProductTs::new(),
        legacy_product_ts_floor: entry.updated_at,
    })];
    if !entry.tags.is_empty() {
        payloads.push(Payload::EntryTags(wire::EntryTags { tags }));
    }
    Ok(payloads)
}

pub fn add_entry(db: &Database, data: InsertEntryData) -> Result<Entry, AppError> {
    throw_known_error(error_codes::DB_ADD, || {
        get_deck(db, &data.deck_id)?.ok_or_else(|| {
            AppError::new(
                error_codes::NOT_FOUND_ENTRIES_ADD_DECK,
                Some(format!("Deck id: {}", data.deck_id)),
            )
        })?;

        let template = get_template(db, &data.template_id)?.ok_or_else(|| {
            AppError::new(
                error_codes::NOT_FOUND_ENTRIES_ADD_TEMPLATE,
                Some(format!("Template id: {}", data.template_id)),
            )
        })?;

        let mut spellings = db.with_conn(tag_spellings)?;
        insert_entry_data(db, &data, &template, &mut spellings)
    })
}

pub fn add_entries(db: &Database, data: Vec<InsertEntryData>) -> Result<AddEntriesResponse, AppError> {
    throw_known_error(error_codes::DB_ADD, || {
        if data.is_empty() {
            return Ok(Vec::new());
        }

        let distinct_deck_ids = distinct(data.iter().map(|entry| &entry.deck_id));
        let decks: HashMap<String, _> = get_decks_by_ids(db, &distinct_deck_ids)?
            .into_iter()
            .map(|deck| (deck.id.clone(), deck))
            .collect();
        let distinct_template_ids = distinct(data.iter().map(|entry| &entry.template_id));
        let templates: HashMap<String, Template> = get_templates_by_ids(db, &distinct_template_ids)?;

        let mut spellings = db.with_conn(tag_spellings)?;
        let mut results = Vec::with_capacity(data.len());
        for entry_data in data {
            if !decks.contains_key(&entry_data.deck_id) {
                results.push(AddEntriesItemResult {
                    error: Some(AddEntriesItemError {
                        code: error_codes::NOT_FOUND_ENTRIES_ADD_DECK.to_string(),
                        details: None,
                    }),
                });
                continue;
            }

            match templates.get(&entry_data.template_id) {
                Some(template) => match insert_entry_data(db, &entry_data, template, &mut spellings) {
                    Ok(_) => results.push(AddEntriesItemResult { error: None }),
                    // WHY: keep the real AppError code/details — flattening to Display
                    // would strip the code consumers translate.
                    Err(e) => results.push(AddEntriesItemResult { error: Some(e.into()) }),
                },
                None => results.push(AddEntriesItemResult {
                    error: Some(AddEntriesItemError {
                        code: error_codes::NOT_FOUND_ENTRIES_ADD_TEMPLATE.to_string(),
                        details: None,
                    }),
                }),
            }
        }

        Ok(results)
    })
}

fn distinct<'a>(ids: impl Iterator<Item = &'a String>) -> Vec<String> {
    let mut ids: Vec<String> = ids.cloned().collect();
    ids.sort_unstable();
    ids.dedup();
    ids
}

fn insert_entry_data(
    db: &Database,
    data: &InsertEntryData,
    template: &Template,
    spellings: &mut HashMap<String, String>,
) -> Result<Entry, AppError> {
    data.validate(&template.content)?;

    let now = get_current_timestamp()?;
    let stored = template_content(&data.content, &template.content.fields);
    let content = serde_json::to_string(&stored)?;
    let new_cards = entry_cards(&template.content.layouts, &stored);
    let tags = serde_json::to_string(&respell_tags(
        normalize_tags(data.tags.as_deref().unwrap_or_default()),
        &[],
        spellings,
    ))?;

    let id = db.with_transaction(|tx| {
        let id = minted_uuidv7(None);
        tx.execute(
            r#"
            INSERT INTO entries (id, deck_id, template_id, source_id, content, tags, created_at, updated_at)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL)
            "#,
            params![id, data.deck_id, data.template_id, data.source_id, content, tags, now],
        )?;

        let mut capture = Capture::begin(tx)?;
        for payload in create_payloads(tx, &id)? {
            capture.write(&id, Some(&data.deck_id), &payload)?;
        }
        create_cards(&mut capture, tx, &id, &data.deck_id, &new_cards, now)?;

        Ok(id)
    })?;

    get_entry(db, &id)?.ok_or_else(|| AppError::new(error_codes::DB_ADD, None))
}

// INVARIANT: a new card's id follows from its entry, layout, and cloze number, so two devices that make the same card
// before they sync make one card: the space keeps the first create, and both devices' reviews join it
// (PROTOCOL.md §Primary keys). Changing the recipe would split the cards two app versions make.
fn card_id(entry_id: &str, layout_id: &str, cloze_number: u32) -> String {
    let digest = Sha256::digest(format!("{entry_id}\n{layout_id}\n{cloze_number}"));
    let mut bytes = [0; 16];
    for (byte, hashed) in bytes.iter_mut().zip(digest) {
        *byte = hashed;
    }
    Builder::from_bytes(bytes)
        .with_variant(Variant::RFC4122)
        .with_version(Version::Custom)
        .into_uuid()
        .to_string()
}

/// Creates each of `new_cards` that entry `entry_id` does not have yet, and returns how many it created.
pub(crate) fn create_cards(
    capture: &mut Capture<'_>,
    conn: &Connection,
    entry_id: &str,
    deck_id: &str,
    new_cards: &[EntryCard<'_>],
    now: i64,
) -> Result<usize, AppError> {
    let mut has_card =
        conn.prepare("SELECT 1 FROM cards WHERE entry_id = ?1 AND layout_id = ?2 AND cloze_number = ?3")?;
    let mut created = 0;
    for (position, card) in (0_i64..).zip(new_cards) {
        let layout_id = card.layout.id.as_str();
        if has_card.exists(params![entry_id, layout_id, card.cloze_number])? {
            continue;
        }
        let id = card_id(entry_id, layout_id, card.cloze_number);
        // WHY: derived ids do not sort by age, so each card of one write is a millisecond younger than the one before;
        // lists and lessons then keep them in layout and cloze-number order.
        conn.execute(
            r#"
            INSERT INTO cards (id, entry_id, deck_id, layout_id, state, due_at, stability, stability_fast,
                               difficulty, scheduled_days, learning_steps, reps, lapses, last_reviewed_at,
                               created_at, cloze_number)
            VALUES (?1, ?2, ?3, ?4, 0, NULL, 0, 0, 0, 0, 0, 0, 0, NULL, ?5, ?6)
            "#,
            params![id, entry_id, deck_id, layout_id, now + position, card.cloze_number],
        )?;
        capture.write(&id, Some(entry_id), &cards::create_payload(conn, &id)?)?;
        created += 1;
    }
    Ok(created)
}

/// An entry of a template, with the cards its content makes that it does not have.
pub(crate) struct MissingCards<'t> {
    pub entry_id: String,
    pub deck_id: String,
    pub cards: Vec<EntryCard<'t>>,
}

/// The cards the template's entries lack (ENTRIES.md §Cards of an Entry). Entries come oldest first, so cards created
/// from the list keep that order.
pub(crate) fn missing_template_cards<'t>(
    conn: &Connection,
    template_id: &str,
    layouts: &'t [TemplateLayout],
) -> Result<Vec<MissingCards<'t>>, AppError> {
    let mut entries =
        conn.prepare("SELECT id, deck_id, content FROM entries WHERE template_id = ?1 ORDER BY created_at, id")?;
    let mut cards_of = conn.prepare("SELECT layout_id, cloze_number FROM cards WHERE entry_id = ?1")?;
    let rows = entries.query_map(params![template_id], |row| {
        let content_str: String = row.get(2)?;
        let content: EntryContent = parse_json_column(2, &content_str)?;
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, content))
    })?;
    let mut missing = Vec::new();
    for row in rows {
        let (entry_id, deck_id, content) = row?;
        let existing = cards_of
            .query_map(params![entry_id], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, u32>(1)?))
            })?
            .collect::<Result<HashSet<_>, _>>()?;
        let cards: Vec<EntryCard<'t>> = entry_cards(layouts, &content)
            .into_iter()
            .filter(|card| !existing.contains(&(card.layout.id.clone(), card.cloze_number)))
            .collect();
        if !cards.is_empty() {
            missing.push(MissingCards {
                entry_id,
                deck_id,
                cards,
            });
        }
    }
    Ok(missing)
}

// WHY: a push never splits a cohort, and the server takes at most `MAX_PUSH_ITEMS` envelopes in one push; a thousand
// cards also fit the engine's 2,000-envelope batch, as a delete's cohort does (`DELETE_COHORT_ENTRIES`).
const CREATE_COHORT_CARDS: usize = 1_000;

/// Creates the cards the template's entries lack, inside the caller's transaction, one cohort per thousand cards.
/// Returns how many it created.
pub(crate) fn create_template_cards(
    tx: &Connection,
    template_id: &str,
    layouts: &[TemplateLayout],
    now: i64,
) -> Result<usize, AppError> {
    let missing = missing_template_cards(tx, template_id, layouts)?;
    let mut created = 0;
    let mut in_cohort = 0;
    let mut capture = Capture::begin(tx)?;
    for entry in &missing {
        // INVARIANT: an entry's cards share a cohort, so no cohort passes the cap by more than one entry's cards.
        if in_cohort > 0 && in_cohort + entry.cards.len() > CREATE_COHORT_CARDS {
            capture = Capture::begin(tx)?;
            in_cohort = 0;
        }
        let count = create_cards(&mut capture, tx, &entry.entry_id, &entry.deck_id, &entry.cards, now)?;
        created += count;
        in_cohort += count;
    }
    Ok(created)
}

pub fn update_entry(db: &Database, data: UpdateEntryData) -> Result<Entry, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        let original = get_entry(db, &data.id)?.ok_or_else(|| {
            AppError::new(
                error_codes::NOT_FOUND_ENTRIES_UPDATE_ENTRY,
                Some(format!("Entry id: {}", data.id)),
            )
        })?;

        let template = get_template(db, &original.template_id)?.ok_or_else(|| {
            AppError::new(
                error_codes::NOT_FOUND_ENTRIES_UPDATE_TEMPLATE,
                Some(format!("Template id: {}", original.template_id)),
            )
        })?;

        data.values.validate(&template.content)?;

        let now = get_current_timestamp()?;
        let values_content = template_content(&data.values.content, &template.content.fields);
        let content = serde_json::to_string(&values_content)?;
        let new_cards = entry_cards(&template.content.layouts, &values_content);

        db.with_transaction(|tx| {
            // WHY: the sync engine applies remote envelopes over this connection between two lock
            // acquisitions, so `original` may be stale. Decide what to capture from this read.
            let Some(current) = select_entry(tx, &data.id)? else {
                return Ok(());
            };
            let tags = match &data.values.tags {
                Some(tags) => respell_tags(normalize_tags(tags), &current.tags, &mut tag_spellings(tx)?),
                None => current.tags.clone(),
            };
            let mut capture = Capture::begin(tx)?;
            // INVARIANT: a save with nothing changed writes nothing. Sync derives `updated_at` from the field groups
            // (PROTOCOL.md, `updated_at`), so moving it without a captured change would show a time no other device
            // has. A tag change is not an edit, so it leaves `updated_at` alone.
            if current.content != values_content {
                tx.execute(
                    "UPDATE entries SET content = ?1, updated_at = ?2 WHERE id = ?3",
                    params![content, now, data.id],
                )?;
                capture.write(
                    &data.id,
                    Some(&current.deck_id),
                    &Payload::EntryContent(wire::EntryContent {
                        content,
                        updated_at: Some(now),
                    }),
                )?;
                create_cards(&mut capture, tx, &data.id, &current.deck_id, &new_cards, now)?;
            }
            if current.tags != tags {
                write_tags(tx, &mut capture, &data.id, &current.deck_id, &tags)?;
            }

            Ok(())
        })?;

        get_entry(db, &data.id)?.ok_or_else(|| AppError::new(error_codes::DB_UPDATE, None))
    })
}

fn write_tags(
    tx: &Connection,
    capture: &mut Capture<'_>,
    id: &str,
    deck_id: &str,
    tags: &[String],
) -> Result<(), AppError> {
    let tags = serde_json::to_string(tags)?;
    tx.execute("UPDATE entries SET tags = ?1 WHERE id = ?2", params![tags, id])?;
    capture.write(id, Some(deck_id), &Payload::EntryTags(wire::EntryTags { tags }))
}

/// Adds and removes tags on the entries (`UpdateEntriesTagsData`); an entry whose tags do not change is not written.
pub fn update_entries_tags(db: &Database, data: UpdateEntriesTagsData) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_transaction(|tx| {
            let mut spellings = tag_spellings(tx)?;
            // WHY: one envelope per changed entry, so a chunk of them fits one push as a delete's does.
            for chunk in data.ids.chunks(DELETE_COHORT_ENTRIES) {
                let mut capture = Capture::begin(tx)?;
                for id in chunk {
                    let Some(entry) = select_entry(tx, id)? else {
                        continue;
                    };
                    let changed = change_tags(&entry.tags, &data.add, &data.remove);
                    let tags = respell_tags(changed, &entry.tags, &mut spellings);
                    if tags != entry.tags {
                        write_tags(tx, &mut capture, id, &entry.deck_id, &tags)?;
                    }
                }
            }
            Ok(())
        })
    })
}

// WHY: a push never splits a cohort, and the server takes at most `MAX_PUSH_ITEMS` envelopes in one push. A thousand
// tombstones also fit the engine's 2,000-envelope batch, so no cohort has to go out alone past the engine's cap. An
// entry's tombstone fences its cards and their reviews, so they add no envelope.
const DELETE_COHORT_ENTRIES: usize = 1_000;

/// Deletes the entries, with their cards and the cards' reviews; an id with no entry is skipped.
pub fn delete_entries(db: &Database, data: DeleteEntriesData) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_DELETE, || {
        // INVARIANT: one transaction, so the delete stays whole on this device. Each chunk is its own cohort, so
        // another device may show part of it until its next pull (PROTOCOL.md, Cohorts).
        db.with_transaction(|tx| {
            for chunk in data.ids.chunks(DELETE_COHORT_ENTRIES) {
                let mut capture = Capture::begin(tx)?;
                let mut deck_of = tx.prepare("SELECT deck_id FROM entries WHERE id = ?1")?;
                for id in chunk {
                    let deck_id: Option<String> = deck_of.query_row(params![id], |row| row.get(0)).optional()?;
                    if let Some(deck_id) = deck_id {
                        capture.delete(Kind::Entries, id, Some(&deck_id), None)?;
                    }
                }
                let in_list = vec!["?"; chunk.len()].join(", ");
                tx.execute(
                    &format!(
                        "DELETE FROM reviews WHERE card_id IN (SELECT id FROM cards WHERE entry_id IN ({in_list}))"
                    ),
                    params_from_iter(chunk),
                )?;
                tx.execute(
                    &format!("DELETE FROM cards WHERE entry_id IN ({in_list})"),
                    params_from_iter(chunk),
                )?;
                tx.execute(
                    &format!("DELETE FROM entries WHERE id IN ({in_list})"),
                    params_from_iter(chunk),
                )?;
            }

            Ok(())
        })
    })
}
