//! Entry rows — mirrors `@koloda/srs` `entries.ts`.
//!
//! An entry holds the content its cards study; each card studies it through one layout of the entry's template
//! (ENTRIES.md).

use koloda_sync_proto::payload::attachment_ids_in;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

use crate::app::error::{error_codes, AppError};
use crate::domain::cloze::cloze_numbers;
use crate::domain::common::trim_js_whitespace;
use crate::domain::templates::{TemplateContent, TemplateField, TemplateLayout};
use crate::domain::time::{
    default_now, deserialize_optional_timestamp, deserialize_timestamp, serialize_optional_timestamp,
    serialize_timestamp,
};

pub type EntryContent = HashMap<String, EntryContentField>;

// INVARIANT: twins in `@koloda/srs` `entries.ts`. Content within both fits the envelope that carries it to other devices
// (`koloda_sync_proto::envelope`), whose header names every linked file; one that did not would stop sync.
pub const MAX_CONTENT_BYTES: usize = 500_000;
pub const MAX_LINKED_FILES: usize = 200;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EntryContentField {
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub deck_id: String,
    pub template_id: String,
    pub source_id: Option<String>,
    pub content: EntryContent,
    pub tags: Vec<String>,
    #[serde(
        default = "default_now",
        deserialize_with = "deserialize_timestamp",
        serialize_with = "serialize_timestamp"
    )]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub created_at: i64,
    #[serde(
        default,
        deserialize_with = "deserialize_optional_timestamp",
        serialize_with = "serialize_optional_timestamp"
    )]
    #[cfg_attr(feature = "ts", ts(type = "Date | null"))]
    pub updated_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct InsertEntryData {
    pub deck_id: String,
    pub template_id: String,
    pub content: EntryContent,
    /// Where an imported entry came from, so a second import finds it (`tasks/backlog/anki-import.md`).
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub source_id: Option<String>,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub tags: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateEntryValues {
    pub content: EntryContent,
    // WHY: absent keeps the entry's tags, so a host that does not show them (the phone) edits the content alone.
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub tags: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateEntryData {
    pub id: String,
    pub values: UpdateEntryValues,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DeleteEntriesData {
    pub ids: Vec<String>,
}

/// Adds `add` to each entry and removes `remove` with its children (`change_tags`); an id with no entry is skipped.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateEntriesTagsData {
    pub ids: Vec<String>,
    pub add: Vec<String>,
    pub remove: Vec<String>,
}

/// Per-item batch-add result — mirrors `@koloda/srs` `InsertEntriesResponse`.
///
/// Success items omit `error` (serialize as `{}`); failures keep the structured
/// `code`/`details` so consumers can translate codes instead of parsing strings.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AddEntriesItemResult {
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub error: Option<AddEntriesItemError>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AddEntriesItemError {
    pub code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub details: Option<String>,
}

impl From<AppError> for AddEntriesItemError {
    fn from(err: AppError) -> Self {
        Self {
            code: err.code,
            details: err.details,
        }
    }
}

pub type AddEntriesResponse = Vec<AddEntriesItemResult>;

impl InsertEntryData {
    pub fn validate(&self, template: &TemplateContent) -> Result<(), AppError> {
        validate_entry_content(&self.content, template)
    }
}

impl UpdateEntryValues {
    pub fn validate(&self, template: &TemplateContent) -> Result<(), AppError> {
        validate_entry_content(&self.content, template)
    }
}

/// Every template field is present and every required one has text, the content makes at least one card, and what is
/// stored of it is within the size and file limits.
pub fn validate_entry_content(content: &EntryContent, template: &TemplateContent) -> Result<(), AppError> {
    validate_fields(content, &template.fields)?;
    if entry_cards(&template.layouts, content).is_empty() {
        return Err(AppError::new(error_codes::VALIDATION_ENTRIES_CONTENT_NO_CARDS, None));
    }
    validate_size(&template_content(content, &template.fields))
}

fn validate_size(stored: &EntryContent) -> Result<(), AppError> {
    let json = serde_json::to_string(stored)?;
    if json.len() > MAX_CONTENT_BYTES {
        return Err(AppError::new(
            error_codes::VALIDATION_ENTRIES_CONTENT_TOO_LARGE,
            Some(format!("{} bytes, at most {MAX_CONTENT_BYTES}", json.len())),
        ));
    }
    let files = attachment_ids_in(&json).len();
    if files > MAX_LINKED_FILES {
        return Err(AppError::new(
            error_codes::VALIDATION_ENTRIES_CONTENT_TOO_MANY_FILES,
            Some(format!("{files} files, at most {MAX_LINKED_FILES}")),
        ));
    }
    Ok(())
}

fn validate_fields(content: &EntryContent, template_fields: &[TemplateField]) -> Result<(), AppError> {
    // ENTRIES.md §Content: every template field must be present; optional fields may be empty.
    // WHY: Twin of `@koloda/srs` `getEntryContentValidation` (`z.object` rejects absent keys); missing
    // keys reuse field-empty because the UI catalog translates only that code.
    for field in template_fields {
        let field_value = content.get(field.id.as_str()).ok_or_else(|| {
            AppError::new(
                error_codes::VALIDATION_ENTRIES_CONTENT_FIELD_EMPTY,
                Some(format!("Field id: {}", field.id)),
            )
        })?;

        if field.is_required && field_value.text.is_empty() {
            return Err(AppError::new(
                error_codes::VALIDATION_ENTRIES_CONTENT_FIELD_EMPTY,
                Some(format!("Field id: {}", field.id)),
            ));
        }
    }

    Ok(())
}

/// One card an entry makes: a layout, and for a cloze layout the cloze number, else 0.
#[derive(Debug, Clone, Copy)]
pub struct EntryCard<'t> {
    pub layout: &'t TemplateLayout,
    pub cloze_number: u32,
}

/// The cards `content` makes, in template order (ENTRIES.md §Cards of an Entry): for a cloze layout one for each
/// cloze number of its cloze field, ascending; for another, one when a display item's field has text other than
/// whitespace.
pub fn entry_cards<'t>(layouts: &'t [TemplateLayout], content: &EntryContent) -> Vec<EntryCard<'t>> {
    let text = |field: &str| content.get(field).map(|value| value.text.as_str());
    layouts
        .iter()
        .flat_map(|layout| {
            let numbers = match layout.cloze_field() {
                Some(field) => text(field).map(cloze_numbers).unwrap_or_default(),
                None => {
                    let shows = layout.items.iter().any(|item| {
                        item.operation == "display"
                            && text(&item.field).is_some_and(|text| !trim_js_whitespace(text).is_empty())
                    });
                    if shows {
                        vec![0]
                    } else {
                        Vec::new()
                    }
                }
            };
            numbers
                .into_iter()
                .map(move |cloze_number| EntryCard { layout, cloze_number })
        })
        .collect()
}

// WHY: twin of `@koloda/srs` `getEntryContentValidation`, whose `z.object` strips keys it does not list.
// Values for fields outside the entry's template are not stored (ENTRIES.md §Content).
pub fn template_content(content: &EntryContent, template_fields: &[TemplateField]) -> EntryContent {
    content
        .iter()
        .filter(|(key, _)| template_fields.iter().any(|field| field.id == **key))
        .map(|(key, value)| (key.clone(), value.clone()))
        .collect()
}
