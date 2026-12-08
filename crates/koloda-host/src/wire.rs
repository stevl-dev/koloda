//! Argument and result types that exist only at the host boundary; the rest are the `koloda` domain types.

use std::num::NonZeroU32;

use base64::prelude::{Engine as _, BASE64_STANDARD};
use koloda::app::error::{error_codes, AppError};
use koloda::domain::attachments::{AddAttachmentData, Attachment};
use koloda::domain::settings::SettingsName;
use koloda::domain::time::{deserialize_timestamp, serialize_timestamp};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct IdArgs {
    pub id: String,
}

/// A file on this computer, named by its absolute path.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct PathArgs {
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct IdsArgs {
    pub ids: Vec<String>,
}

/// A stored audio or video file: its absolute path and the attachment's mime.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct AttachmentFile {
    pub path: String,
    pub mime: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct SettingsNameArgs {
    pub name: SettingsName,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct SettingsWriteArgs {
    pub name: SettingsName,
    // WHY: `unknown` in TS: the repo validates the content per name, and a TS settings type need not fit `JsonValue`.
    #[cfg_attr(feature = "ts", ts(type = "unknown"))]
    pub content: Value,
}

// WHY: JSON has no bytes, and `toWire` walks a `Uint8Array` as a plain object, so attachment bytes cross as base64.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct AddAttachmentArgs {
    pub bytes: String,
    #[cfg_attr(feature = "ts", ts(optional = nullable))]
    pub width: Option<NonZeroU32>,
    #[cfg_attr(feature = "ts", ts(optional = nullable))]
    pub height: Option<NonZeroU32>,
}

impl AddAttachmentArgs {
    pub fn decode(self) -> Result<AddAttachmentData, AppError> {
        let bytes = BASE64_STANDARD
            .decode(self.bytes)
            .map_err(|e| AppError::new(error_codes::UNKNOWN, Some(e.to_string())))?;
        Ok(AddAttachmentData {
            bytes,
            width: self.width,
            height: self.height,
        })
    }
}

/// An attachment's metadata with its bytes in base64.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct AttachmentContent {
    #[serde(flatten)]
    pub attachment: Attachment,
    pub bytes: String,
}

impl AttachmentContent {
    pub fn new(attachment: Attachment, bytes: &[u8]) -> Self {
        Self {
            attachment,
            bytes: BASE64_STANDARD.encode(bytes),
        }
    }
}

// WHY: the conversation store shares `Attachment` with card attachments in Rust, but also takes PDF and text files
// (docs/decisions/MEDIA-STORAGE.md); this copy gives TS the wider MIME type. Twin of `@koloda/srs`
// `ConversationAttachment`.
/// A conversation file's metadata.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ConversationAttachment {
    pub id: String,
    #[cfg_attr(
        feature = "ts",
        ts(
            type = "\"image/png\" | \"image/jpeg\" | \"image/gif\" | \"image/webp\" | \"image/avif\" | \"application/pdf\" | \"text/plain\""
        )
    )]
    pub mime: String,
    pub size: i64,
    pub width: Option<u32>,
    pub height: Option<u32>,
    #[serde(deserialize_with = "deserialize_timestamp", serialize_with = "serialize_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub created_at: i64,
}

impl From<Attachment> for ConversationAttachment {
    fn from(attachment: Attachment) -> Self {
        Self {
            id: attachment.id,
            mime: attachment.mime,
            size: attachment.size,
            width: attachment.width,
            height: attachment.height,
            created_at: attachment.created_at,
        }
    }
}

/// A conversation file's metadata with its bytes in base64.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct ConversationAttachmentContent {
    #[serde(flatten)]
    pub attachment: ConversationAttachment,
    pub bytes: String,
}
