//! Card templates — mirrors `@koloda/srs` `templateValidation`.
//!
//! `is_locked` is computed on read when cards reference the template; inserts omit it.

use serde::{Deserialize, Serialize};

use crate::app::error::{error_codes, AppError};
use crate::domain::common::{trim_js_whitespace, validate_notes, validate_title, validate_uuid};
use crate::domain::time::{
    deserialize_optional_timestamp, deserialize_timestamp, serialize_optional_timestamp, serialize_timestamp,
};

const FIELD_TYPES: &[&str] = &["text", "markdown"];
const LAYOUT_OPERATIONS: &[&str] = &["display", "reveal", "type", "cloze"];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Template {
    pub id: String,
    pub title: String,
    pub content: TemplateContent,
    pub is_locked: bool,
    // WHY: empty notes are left out, as web's Zod rows leave them out; `default` accepts a missing key or `null`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub notes: Option<String>,
    // WHY: accepts the RFC 3339 string `serialize_timestamp` emits, so the wire shape round-trips.
    #[serde(deserialize_with = "deserialize_timestamp", serialize_with = "serialize_timestamp")]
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

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TemplateContent {
    pub fields: Vec<TemplateField>,
    pub layouts: Vec<TemplateLayout>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TemplateLayout {
    pub id: String,
    pub title: String,
    pub items: Vec<TemplateLayoutItem>,
}

impl TemplateLayout {
    /// The field whose cloze numbers make this layout's cards; `None` for a layout that is not cloze.
    pub fn cloze_field(&self) -> Option<&str> {
        self.items
            .iter()
            .find(|item| item.operation == "cloze")
            .map(|item| item.field.as_str())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TemplateField {
    pub id: String,
    pub title: String,
    #[serde(rename = "type")]
    // WHY: Rust keeps a `String` and validates it on write; the union is the TS type's, held in step by
    // `libs/native-host/src/lib/generated-types.test.ts`.
    #[cfg_attr(feature = "ts", ts(type = "\"text\" | \"markdown\""))]
    pub field_type: String,
    pub is_required: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TemplateLayoutItem {
    pub field: String,
    // WHY: Rust keeps a `String` and validates it on write; the union is the TS type's, held in step by
    // `libs/native-host/src/lib/generated-types.test.ts`.
    #[cfg_attr(feature = "ts", ts(type = "\"type\" | \"display\" | \"reveal\" | \"cloze\""))]
    pub operation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct InsertTemplateData {
    pub title: String,
    pub content: TemplateContent,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateTemplateValues {
    pub title: String,
    pub content: TemplateContent,
    // WHY: full-update semantics like the TS layer — None clears the note (stores NULL).
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateTemplateData {
    pub id: String,
    pub values: UpdateTemplateValues,
}

/// A template's id and the layouts a save would give it, to count the cards that save would create.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CountNewCardsData {
    pub id: String,
    pub layouts: Vec<TemplateLayout>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CloneTemplateData {
    pub title: String,
    pub source_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DeleteTemplateData {
    pub id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TemplateDeck {
    pub id: String,
    pub title: String,
}

impl TemplateContent {
    /// The content as stored: layout titles trimmed, as the TS schema's title transform trims them.
    pub fn normalized(&self) -> TemplateContent {
        TemplateContent {
            fields: self.fields.clone(),
            layouts: self
                .layouts
                .iter()
                .map(|layout| TemplateLayout {
                    title: trim_js_whitespace(&layout.title).to_string(),
                    ..layout.clone()
                })
                .collect(),
        }
    }
}

impl InsertTemplateData {
    pub fn validate(&self) -> Result<(), AppError> {
        validate_title(&self.title)?;
        validate_template_content(&self.content, None)
    }
}

impl UpdateTemplateValues {
    pub fn validate(&self, original: Option<&TemplateContent>) -> Result<(), AppError> {
        validate_title(&self.title)?;
        validate_notes(self.notes.as_deref())?;
        validate_template_content(&self.content, original)
    }
}

fn validate_template_content(
    content: &TemplateContent,
    // WHY: Some = locked-template update (field lock validation applies), None = create.
    original: Option<&TemplateContent>,
) -> Result<(), AppError> {
    if content.fields.is_empty() {
        return Err(AppError::new(error_codes::VALIDATION_TEMPLATES_FIELDS_TOO_FEW, None));
    }

    if content.layouts.is_empty() {
        return Err(AppError::new(error_codes::VALIDATION_TEMPLATES_LAYOUTS_TOO_FEW, None));
    }

    // WHY: ids must be uuid-shaped, mirroring the TS `z.uuid()` twins. Shape is
    // checked before the value checks so a bad id reports the id code, same as
    // zod issue ordering on the TS side.
    for field in &content.fields {
        validate_uuid(&field.id, error_codes::VALIDATION_TEMPLATES_FIELDS_ID)?;

        if !FIELD_TYPES.contains(&field.field_type.as_str()) {
            return Err(AppError::new(
                error_codes::VALIDATION_TEMPLATES_FIELDS_TYPE,
                Some(format!("Invalid field type: {}", field.field_type)),
            ));
        }
    }

    for layout in &content.layouts {
        validate_uuid(&layout.id, error_codes::VALIDATION_TEMPLATES_LAYOUTS_ID)?;
        validate_title(&layout.title)?;

        if layout.items.is_empty() {
            return Err(AppError::new(error_codes::VALIDATION_TEMPLATES_LAYOUT_TOO_FEW, None));
        }

        for item in &layout.items {
            validate_uuid(&item.field, error_codes::VALIDATION_TEMPLATES_LAYOUT_FIELD)?;

            if !LAYOUT_OPERATIONS.contains(&item.operation.as_str()) {
                return Err(AppError::new(
                    error_codes::VALIDATION_TEMPLATES_LAYOUT_OPERATION,
                    Some(format!("Invalid layout operation: {}", item.operation)),
                ));
            }
        }
    }

    let mut field_ids = std::collections::HashSet::new();
    for field in &content.fields {
        if !field_ids.insert(field.id.as_str()) {
            return Err(AppError::new(
                error_codes::VALIDATION_TEMPLATES_FIELDS_DUPLICATE_ID,
                None,
            ));
        }
    }

    // INVARIANT: a card names its layout by id (TEMPLATES.md §Relationships), so ids are unique in a template.
    let mut layout_ids = std::collections::HashSet::new();
    for layout in &content.layouts {
        if !layout_ids.insert(layout.id.as_str()) {
            return Err(AppError::new(
                error_codes::VALIDATION_TEMPLATES_LAYOUTS_DUPLICATE_ID,
                None,
            ));
        }

        // INVARIANT: one item per field in each layout (TEMPLATES.md §Relationships); the editor keys item rows by
        // field.
        let mut layout_field_ids = std::collections::HashSet::new();
        for item in &layout.items {
            if !field_ids.contains(item.field.as_str()) {
                return Err(AppError::new(
                    error_codes::VALIDATION_TEMPLATES_LAYOUT_MISSING_FIELD,
                    Some(format!("Non-existent field id in layout: {}", item.field)),
                ));
            }
            if !layout_field_ids.insert(item.field.as_str()) {
                return Err(AppError::new(
                    error_codes::VALIDATION_TEMPLATES_LAYOUT_DUPLICATE_FIELD,
                    None,
                ));
            }
        }

        // INVARIANT: a cloze card is one number of one field's text (TEMPLATES.md §Layout).
        if layout.items.iter().filter(|item| item.operation == "cloze").count() > 1 {
            return Err(AppError::new(
                error_codes::VALIDATION_TEMPLATES_LAYOUT_TOO_MANY_CLOZE,
                None,
            ));
        }
    }

    if let Some(orig) = original {
        validate_locked_template_fields(&orig.fields, &content.fields)?;
        validate_locked_template_layouts(&orig.layouts, &content.layouts)?;
    }

    Ok(())
}

// WHY: a layout's cards hold its review history, so a locked save keeps every stored layout (TEMPLATES.md §Locking).
// One that became cloze, or stopped being it, would keep its cards beside the new ones, showing the same text.
fn validate_locked_template_layouts(original: &[TemplateLayout], updated: &[TemplateLayout]) -> Result<(), AppError> {
    if original.iter().all(|orig| {
        updated
            .iter()
            .any(|layout| layout.id == orig.id && layout.cloze_field().is_some() == orig.cloze_field().is_some())
    }) {
        Ok(())
    } else {
        Err(AppError::new(error_codes::VALIDATION_TEMPLATES_UPDATE_LOCKED, None))
    }
}

fn validate_locked_template_fields(original: &[TemplateField], updated: &[TemplateField]) -> Result<(), AppError> {
    let keeps_every_field = original.iter().all(|orig_field| {
        updated.iter().any(|field| {
            field.id == orig_field.id
                && field.field_type == orig_field.field_type
                && field.is_required == orig_field.is_required
        })
    });

    if keeps_every_field {
        Ok(())
    } else {
        // WHY: no details; the translated message says what a locked save rejects, the same on both hosts.
        Err(AppError::new(error_codes::VALIDATION_TEMPLATES_UPDATE_LOCKED, None))
    }
}
