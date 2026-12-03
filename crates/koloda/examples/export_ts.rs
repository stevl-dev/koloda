//! Writes the TS types of the data commands' arguments and results, and the types they contain, to the directory
//! given as the first argument (`bun run check:host-types` passes `libs/native-host/src/generated`).
//!
//! INVARIANT: the roots are the argument and result types of the repo functions the hosts' data commands call.
//!
//! The types are what JS code holds, not the JSON on the wire: a timestamp is a `Date` (`ts(type = "Date")`), since
//! `toWire` sends any `Date` as epoch ms and `fromWire` revives the RFC 3339 string under `TIMESTAMP_FIELD_KEYS`.

use koloda::domain::{
    ai::{AIProfile, AISecrets},
    algorithms::{
        Algorithm, AlgorithmDeck, CloneAlgorithmData, DeleteAlgorithmData, InsertAlgorithmData, UpdateAlgorithmData,
    },
    attachments::{Attachment, SweepAttachmentsData},
    cards::{
        AddCardsItemResult, Card, CardCount, DeleteCardData, DeleteCardsData, InsertCardData, ResetCardProgressData,
        UpdateCardData,
    },
    conversations::{Conversation, SetConversationInput},
    decks::{Deck, DeleteDeckData, InsertDeckData, UpdateDeckData},
    lessons::{GetLessonDataParams, GetLessonsParams, LessonData, LessonResultData, LessonsResult},
    optimizer::ApplyAlgorithmOptimizationData,
    reviews::{GetReviewsData, Review, TodaysReviewTotals},
    settings::{Settings, SettingsName},
    statistics::{GetStatisticsData, Statistics},
    templates::{
        CloneTemplateData, DeleteTemplateData, InsertTemplateData, Template, TemplateDeck, UpdateTemplateData,
    },
};
use ts_rs::{Config, ExportError, TS};

fn main() -> Result<(), ExportError> {
    let dir = std::env::args()
        .nth(1)
        .expect("the output directory is the first argument");
    // WHY: integers cross as JSON numbers; ts-rs maps `i64` and `u64` to `bigint` unless told otherwise.
    let config = Config::new().with_large_int("number").with_out_dir(dir);

    AIProfile::export_all(&config)?;
    AISecrets::export_all(&config)?;
    Algorithm::export_all(&config)?;
    AlgorithmDeck::export_all(&config)?;
    CloneAlgorithmData::export_all(&config)?;
    DeleteAlgorithmData::export_all(&config)?;
    InsertAlgorithmData::export_all(&config)?;
    UpdateAlgorithmData::export_all(&config)?;
    ApplyAlgorithmOptimizationData::export_all(&config)?;
    Attachment::export_all(&config)?;
    SweepAttachmentsData::export_all(&config)?;
    AddCardsItemResult::export_all(&config)?;
    Card::export_all(&config)?;
    CardCount::export_all(&config)?;
    DeleteCardData::export_all(&config)?;
    DeleteCardsData::export_all(&config)?;
    InsertCardData::export_all(&config)?;
    ResetCardProgressData::export_all(&config)?;
    UpdateCardData::export_all(&config)?;
    Conversation::export_all(&config)?;
    SetConversationInput::export_all(&config)?;
    Deck::export_all(&config)?;
    DeleteDeckData::export_all(&config)?;
    InsertDeckData::export_all(&config)?;
    UpdateDeckData::export_all(&config)?;
    GetLessonDataParams::export_all(&config)?;
    GetLessonsParams::export_all(&config)?;
    LessonData::export_all(&config)?;
    LessonResultData::export_all(&config)?;
    LessonsResult::export_all(&config)?;
    GetReviewsData::export_all(&config)?;
    Review::export_all(&config)?;
    TodaysReviewTotals::export_all(&config)?;
    Settings::export_all(&config)?;
    SettingsName::export_all(&config)?;
    GetStatisticsData::export_all(&config)?;
    Statistics::export_all(&config)?;
    CloneTemplateData::export_all(&config)?;
    DeleteTemplateData::export_all(&config)?;
    InsertTemplateData::export_all(&config)?;
    Template::export_all(&config)?;
    TemplateDeck::export_all(&config)?;
    UpdateTemplateData::export_all(&config)?;
    Ok(())
}
