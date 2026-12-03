//! Argument and result types that exist only at the host boundary; the rest are the `koloda` domain types.

use std::num::NonZeroU32;

use base64::prelude::{Engine as _, BASE64_STANDARD};
use koloda::app::error::{error_codes, AppError};
use koloda::domain::attachments::{AddAttachmentData, Attachment};
use koloda::domain::settings::SettingsName;
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct IdArgs {
    pub id: String,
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
