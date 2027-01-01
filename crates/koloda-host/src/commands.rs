//! The command list. One line per command: its name (the repo function's), argument and result types, flags, and the
//! repo call. The macro builds [`HOST_COMMANDS`], [`dispatch`], and, with the `ts` feature, the TS command map.

use koloda::app::db::Database;
use koloda::app::error::{error_codes, AppError};
use koloda::app::init::{self, DbStatus, SeedData};
use koloda::domain::ai::{AIProfile, AISecrets, AddProfileData, RemoveProfileData, UpdateProfileData};
use koloda::domain::algorithms::{
    Algorithm, AlgorithmDeck, CloneAlgorithmData, DeleteAlgorithmData, InsertAlgorithmData, UpdateAlgorithmData,
};
use koloda::domain::attachments::{Attachment, SweepAttachmentsData};
use koloda::domain::cards::{
    Card, CardCount, GetCardsParams, ResetCardProgressData, ResetCardsProgressData, SetCardsDueDateData,
    SetCardsSuspendedData,
};
use koloda::domain::conversations::{Conversation, ConversationListItem, SetConversationInput};
use koloda::domain::decks::{Deck, DeckSubtreeTotals, DeleteDeckData, InsertDeckData, UpdateDeckData};
use koloda::domain::entries::{
    AddEntriesResponse, DeleteEntriesData, Entry, InsertEntryData, UpdateEntriesTagsData, UpdateEntryData,
};
use koloda::domain::lessons::{GetLessonDataParams, GetLessonsParams, LessonData, LessonResultData, LessonsResult};
use koloda::domain::optimizer::ApplyAlgorithmOptimizationData;
use koloda::domain::reviews::{CardReviewTotals, GetReviewsData, Review, TodaysReviewTotals};
use koloda::domain::settings::{SetSettingsValuesData, Settings};
use koloda::domain::statistics::{GetStatisticsData, Statistics};
use koloda::domain::templates::{
    CloneTemplateData, CountNewCardsData, DeleteTemplateData, InsertTemplateData, Template, TemplateDeck,
    UpdateTemplateData,
};
use koloda::repo;
use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::Value;

use crate::wire::{
    AddAttachmentArgs, AttachmentFile, ConversationAttachment, ConversationAttachmentContent, IdArgs, IdsArgs,
    PathArgs, SettingsNameArgs, SettingsWriteArgs,
};
use crate::Exposure;

/// A command's name and the flags its host acts on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HostCommand {
    pub name: &'static str,
    // INVARIANT: true for a product write. The engine syncs a write only once it hears of it; conversations,
    // conversation files, AI profiles, and attachments are not product writes.
    pub notifies_sync: bool,
    pub exposure: Exposure,
}

// WHY: a wire-shape rejection fails with a `{code, details}` like a domain failure, so the TS side builds a
// translatable `AppError`; `unknown` is enough.
fn from_args<T: DeserializeOwned>(args: Value) -> Result<T, AppError> {
    serde_json::from_value(args).map_err(|e| AppError::new(error_codes::UNKNOWN, Some(e.to_string())))
}

fn to_json<T: Serialize>(value: &T) -> Result<Value, AppError> {
    serde_json::to_value(value).map_err(|e| AppError::new(error_codes::UNKNOWN, Some(e.to_string())))
}

/// Where an attachment's file is, with its mime; `None` for a missing row or no file.
fn attachment_file(db: &Database, id: &str) -> Result<Option<AttachmentFile>, AppError> {
    let Some(path) = repo::attachments::attachment_file_path(db, id)? else {
        return Ok(None);
    };
    Ok(
        repo::attachments::get_attachment(db, id)?.map(|attachment| AttachmentFile {
            path: path.to_string_lossy().into_owned(),
            mime: attachment.mime,
        }),
    )
}

/// The bytes of a conversation attachment with its metadata, or `None` when either is missing.
fn conversation_attachment_content(db: &Database, id: &str) -> Result<Option<ConversationAttachmentContent>, AppError> {
    let Some(attachment) = repo::conversation_attachments::get_conversation_attachment(db, id)? else {
        return Ok(None);
    };
    let bytes = repo::conversation_attachments::get_conversation_attachment_bytes(db, id)?;
    Ok(bytes.map(|bytes| ConversationAttachmentContent::new(attachment, &bytes)))
}

/// The TS of a command's types: `HostCommands` maps each name to one of these.
#[cfg(feature = "ts")]
#[derive(ts_rs::TS)]
pub struct HostCommandTypes<A: ts_rs::TS, R: ts_rs::TS> {
    pub args: A,
    pub result: R,
}

macro_rules! host_commands {
    ($(
        $name:ident($args:ty) -> $result:ty, sync: $sync:literal, $exposure:ident, |$db:ident, $arg:pat_param| $call:expr;
    )*) => {
        /// Every data command, in the order of the list.
        pub const HOST_COMMANDS: &[HostCommand] = &[$(
            HostCommand { name: stringify!($name), notifies_sync: $sync, exposure: Exposure::$exposure },
        )*];

        /// Runs a command on `db` and returns its result as JSON.
        ///
        /// It does not notify the sync engine: the host does, after a command whose `notifies_sync` is true.
        pub fn dispatch(db: &Database, name: &str, args: Value) -> Result<Value, AppError> {
            match name {
                $(stringify!($name) => {
                    let $arg: $args = from_args(args)?;
                    let $db = db;
                    let result: $result = $call?;
                    to_json(&result)
                })*
                _ => Err(AppError::new(error_codes::HOST_UNKNOWN_COMMAND, Some(name.to_string()))),
            }
        }

        /// The command map exported to TS as `HostCommands`: each name to its `{ args; result }`.
        #[cfg(feature = "ts")]
        #[derive(ts_rs::TS)]
        #[ts(rename = "HostCommands")]
        pub struct HostCommandsTs {$(
            pub $name: HostCommandTypes<$args, $result>,
        )*}
    };
}

host_commands! {
    get_db_status(()) -> DbStatus, sync: false, Renderer, |db, ()| init::get_db_status(db);
    // WHY: no sync notice: the database is blank, so it is in no space yet, and joining one backfills these rows.
    seed_db(SeedData) -> (), sync: false, Renderer, |db, data| init::seed_db(db, data);

    get_cards(GetCardsParams) -> Vec<Card>, sync: false, Renderer, |db, p| repo::cards::get_cards(db, &p.deck_id, p.with_subdecks == Some(true));
    get_card_counts(()) -> Vec<CardCount>, sync: false, Renderer, |db, ()| repo::cards::get_card_counts(db);
    add_entry(InsertEntryData) -> Entry, sync: true, Renderer, |db, data| repo::entries::add_entry(db, data);
    add_entries(Vec<InsertEntryData>) -> AddEntriesResponse, sync: true, Renderer,
        |db, data| repo::entries::add_entries(db, data);
    update_entry(UpdateEntryData) -> Entry, sync: true, Renderer, |db, data| repo::entries::update_entry(db, data);
    delete_entries(DeleteEntriesData) -> (), sync: true, Renderer, |db, data| repo::entries::delete_entries(db, data);
    update_entries_tags(UpdateEntriesTagsData) -> (), sync: true, Renderer,
        |db, data| repo::entries::update_entries_tags(db, data);
    get_tags(()) -> Vec<String>, sync: false, Renderer, |db, ()| repo::entries::get_tags(db);
    reset_card_progress(ResetCardProgressData) -> Card, sync: true, Renderer,
        |db, data| repo::cards::reset_card_progress(db, data);
    reset_cards_progress(ResetCardsProgressData) -> (), sync: true, Renderer,
        |db, data| repo::cards::reset_cards_progress(db, data);
    set_cards_due_date(SetCardsDueDateData) -> (), sync: true, Renderer,
        |db, data| repo::cards::set_cards_due_date(db, data);
    set_cards_suspended(SetCardsSuspendedData) -> (), sync: true, Renderer,
        |db, data| repo::cards::set_cards_suspended(db, data);

    get_algorithms(()) -> Vec<Algorithm>, sync: false, Renderer, |db, ()| repo::algorithms::get_algorithms(db);
    get_algorithm(IdArgs) -> Option<Algorithm>, sync: false, Renderer,
        |db, p| repo::algorithms::get_algorithm(db, &p.id);
    get_algorithm_decks(IdArgs) -> Vec<AlgorithmDeck>, sync: false, Renderer,
        |db, p| repo::algorithms::get_algorithm_decks(db, &p.id);
    add_algorithm(InsertAlgorithmData) -> Algorithm, sync: true, Renderer,
        |db, data| repo::algorithms::add_algorithm(db, data);
    clone_algorithm(CloneAlgorithmData) -> Algorithm, sync: true, Renderer,
        |db, data| repo::algorithms::clone_algorithm(db, data);
    update_algorithm(UpdateAlgorithmData) -> Algorithm, sync: true, Renderer,
        |db, data| repo::algorithms::update_algorithm(db, data);
    delete_algorithm(DeleteAlgorithmData) -> (), sync: true, Renderer,
        |db, data| repo::algorithms::delete_algorithm(db, data);
    apply_algorithm_optimization(ApplyAlgorithmOptimizationData) -> Algorithm, sync: true, Renderer,
        |db, data| repo::algorithms::apply_algorithm_optimization(db, data);
    reschedule_algorithm_cards(IdArgs) -> (), sync: true, Renderer,
        |db, p| repo::algorithms::reschedule_algorithm_cards(db, &p.id);

    get_decks(()) -> Vec<Deck>, sync: false, Renderer, |db, ()| repo::decks::get_decks(db);
    get_deck(IdArgs) -> Option<Deck>, sync: false, Renderer, |db, p| repo::decks::get_deck(db, &p.id);
    get_deck_subtree_totals(IdArgs) -> DeckSubtreeTotals, sync: false, Renderer,
        |db, p| repo::decks::get_deck_subtree_totals(db, &p.id);
    add_deck(InsertDeckData) -> Deck, sync: true, Renderer, |db, data| repo::decks::add_deck(db, data);
    update_deck(UpdateDeckData) -> Deck, sync: true, Renderer, |db, data| repo::decks::update_deck(db, data);
    delete_deck(DeleteDeckData) -> (), sync: true, Renderer, |db, data| repo::decks::delete_deck(db, data);

    get_templates(()) -> Vec<Template>, sync: false, Renderer, |db, ()| repo::templates::get_templates(db);
    get_template(IdArgs) -> Option<Template>, sync: false, Renderer, |db, p| repo::templates::get_template(db, &p.id);
    get_template_decks(IdArgs) -> Vec<TemplateDeck>, sync: false, Renderer,
        |db, p| repo::templates::get_template_decks(db, &p.id);
    add_template(InsertTemplateData) -> Template, sync: true, Renderer,
        |db, data| repo::templates::add_template(db, data);
    clone_template(CloneTemplateData) -> Template, sync: true, Renderer,
        |db, data| repo::templates::clone_template(db, data);
    update_template(UpdateTemplateData) -> Template, sync: true, Renderer,
        |db, data| repo::templates::update_template(db, data);
    count_new_cards(CountNewCardsData) -> usize, sync: false, Renderer,
        |db, data| repo::templates::count_new_cards(db, data);
    delete_template(DeleteTemplateData) -> (), sync: true, Renderer,
        |db, data| repo::templates::delete_template(db, data);

    get_settings(SettingsNameArgs) -> Option<Settings>, sync: false, Renderer,
        |db, p| repo::settings::get_settings(db, p.name);
    set_settings(SettingsWriteArgs) -> Settings, sync: true, Renderer,
        |db, p| repo::settings::set_settings(db, p.name, p.content);
    patch_settings(SettingsWriteArgs) -> Settings, sync: true, Renderer,
        |db, p| repo::settings::patch_settings(db, p.name, p.content);
    set_settings_values(SetSettingsValuesData) -> Vec<Value>, sync: true, Renderer,
        |db, data| repo::settings::set_settings_values(db, data);

    get_conversation(IdArgs) -> Option<Conversation>, sync: false, Renderer,
        |db, p| repo::conversations::get_conversation(db, &p.id);
    get_conversations(()) -> Vec<ConversationListItem>, sync: false, Renderer,
        |db, ()| repo::conversations::get_conversations(db);
    set_conversation(SetConversationInput) -> Conversation, sync: false, Renderer,
        |db, input| repo::conversations::set_conversation(db, input);
    delete_conversation(IdArgs) -> (), sync: false, Renderer,
        |db, p| repo::conversations::delete_conversation(db, &p.id);

    get_lessons(GetLessonsParams) -> LessonsResult, sync: false, Renderer,
        |db, params| repo::lessons::get_lessons(db, params);
    get_lesson_data(GetLessonDataParams) -> Option<LessonData>, sync: false, Renderer,
        |db, params| repo::lessons::get_lesson_data(db, &params);
    submit_lesson_result(LessonResultData) -> (), sync: true, Renderer,
        |db, data| repo::lessons::submit_lesson_result(db, data);
    get_reviews(GetReviewsData) -> Vec<Review>, sync: false, Renderer, |db, data| repo::reviews::get_reviews(db, data);
    get_card_review_totals(GetCardsParams) -> Vec<CardReviewTotals>, sync: false, Renderer,
        |db, p| repo::reviews::get_card_review_totals(db, &p.deck_id, p.with_subdecks == Some(true));
    get_todays_review_totals(()) -> TodaysReviewTotals, sync: false, Renderer,
        |db, ()| repo::reviews::get_todays_review_totals(db);
    get_statistics(GetStatisticsData) -> Statistics, sync: false, Renderer,
        |db, data| repo::statistics::get_statistics(db, data);

    // WHY: main-only, as the renderer sends every card file to main by path (`add_attachment_file`); desktop main
    // stores a link embed's fetched bytes through it (`apps/electron/src/media-ipc.ts`).
    add_attachment(AddAttachmentArgs) -> Attachment, sync: false, MainOnly,
        |db, args| repo::attachments::add_image_attachment(db, args.decode()?);
    // WHY: main-only, so the renderer names no path to the repo itself; desktop main checks that a path the renderer
    // sends is a regular file first (`apps/electron/src/media-ipc.ts`).
    add_attachment_file(PathArgs) -> Attachment, sync: false, MainOnly,
        |db, args| repo::attachments::add_attachment_file(db, std::path::Path::new(&args.path));
    get_attachments(IdsArgs) -> Vec<Attachment>, sync: false, Renderer,
        |db, args| repo::attachments::get_attachments(db, &args.ids);
    // WHY: main-only, so no page learns where a file is; desktop main serves it over `koloda-media://<id>`
    // (`apps/electron/src/media-protocol.ts`).
    get_attachment_file(IdArgs) -> Option<AttachmentFile>, sync: false, MainOnly,
        |db, p| attachment_file(db, &p.id);
    sweep_attachments(SweepAttachmentsData) -> (), sync: false, Renderer,
        |db, data| repo::attachments::sweep_attachments(db, data);
    get_conversation_attachment(IdArgs) -> Option<ConversationAttachmentContent>, sync: false, Renderer,
        |db, p| conversation_attachment_content(db, &p.id);
    add_conversation_attachment(AddAttachmentArgs) -> ConversationAttachment, sync: false, Renderer,
        |db, args| repo::conversation_attachments::add_conversation_attachment(db, args.decode()?).map(Into::into);
    sweep_conversation_attachments(SweepAttachmentsData) -> (), sync: false, Renderer,
        |db, data| repo::conversation_attachments::sweep_conversation_attachments(db, data);

    get_ai_profiles(()) -> Vec<AIProfile>, sync: false, Renderer, |db, ()| repo::ai::get_ai_profiles(db);
    get_ai_profile_secrets(IdArgs) -> Option<AISecrets>, sync: false, MainOnly,
        |db, p| repo::ai::get_ai_profile_secrets(db, &p.id);
    add_ai_profile(AddProfileData) -> AIProfile, sync: false, Renderer,
        |db, data| repo::ai::add_ai_profile(db, data.title, data.secrets);
    update_ai_profile(UpdateProfileData) -> AIProfile, sync: false, Renderer,
        |db, data| repo::ai::update_ai_profile(
            db,
            &data.id,
            data.title,
            data.secrets,
            data.whitelist_model_ids,
            data.image_input_model_ids,
            data.pdf_input_model_ids,
        );
    remove_ai_profile(RemoveProfileData) -> (), sync: false, Renderer, |db, data| repo::ai::remove_ai_profile(db, &data.id);
}

/// The TS module holding `HOST_COMMANDS`: each command's name and flags, typed against `HostCommands`.
#[cfg(feature = "ts")]
pub fn host_command_list_ts() -> String {
    let mut out = String::from(
        "// This file was generated by `crates/koloda-host/examples/export_ts.rs`. Do not edit this file manually.\n\
         import type { HostCommands } from \"./HostCommands\";\n\n\
         export const HOST_COMMANDS = [\n",
    );
    for command in HOST_COMMANDS {
        out.push_str(&format!(
            "  {{ name: \"{}\", notifiesSync: {}, exposure: \"{}\" }},\n",
            command.name,
            command.notifies_sync,
            command.exposure.as_str()
        ));
    }
    out.push_str(
        "] as const satisfies ReadonlyArray<{\n  name: keyof HostCommands;\n  notifiesSync: boolean;\n  \
         exposure: \"renderer\" | \"main-only\";\n}>;\n",
    );
    out
}
