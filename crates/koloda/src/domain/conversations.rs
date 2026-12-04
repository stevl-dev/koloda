//! Assistant chat rows — mirrors `@koloda/app` conversations API.
//!
//! `Conversation.state` is an opaque JSON blob owned by TS; do not interpret or reshape it here.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::domain::time::{
    default_now, deserialize_optional_timestamp, deserialize_timestamp, serialize_optional_timestamp,
    serialize_timestamp,
};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Conversation {
    pub id: String,
    pub title: Option<String>,
    // INVARIANT: `state` is an opaque assistant UI blob owned by TS
    // (`libs/assistant-react/.../conversation-reducer`, persistence coerce/normalize).
    // Rust stores and returns it without interpreting shape.
    // WHY: the state is opaque to Rust; `@koloda/assistant` owns its shape.
    #[cfg_attr(feature = "ts", ts(type = "unknown"))]
    pub state: Value,
    #[serde(
        default = "default_now",
        serialize_with = "serialize_timestamp",
        deserialize_with = "deserialize_timestamp"
    )]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub created_at: i64,
    #[serde(
        default,
        serialize_with = "serialize_optional_timestamp",
        deserialize_with = "deserialize_optional_timestamp"
    )]
    #[cfg_attr(feature = "ts", ts(type = "Date | null"))]
    pub updated_at: Option<i64>,
}

/// A conversation list row: the stored summary of `state`, never `state` itself (mirrors `ConversationListItem`).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ConversationListItem {
    pub id: String,
    pub title: Option<String>,
    #[serde(serialize_with = "serialize_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub created_at: i64,
    #[serde(serialize_with = "serialize_optional_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date | null"))]
    pub updated_at: Option<i64>,
    pub has_turns: bool,
    pub is_unread: bool,
}

#[derive(Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct SetConversationInput {
    pub id: String,
    // WHY: the state is opaque to Rust; `@koloda/assistant` owns its shape.
    #[cfg_attr(feature = "ts", ts(type = "unknown"))]
    pub state: Value,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional = nullable))]
    pub title: Option<String>,
    #[serde(default, deserialize_with = "deserialize_optional_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date | null", optional = nullable))]
    pub updated_at: Option<i64>,
    // INVARIANT: the list's summary of `state`, computed by TS (`conversationHasTurns`, `conversationIsUnread`);
    // stored as given, never derived here.
    pub has_turns: bool,
    pub is_unread: bool,
}
