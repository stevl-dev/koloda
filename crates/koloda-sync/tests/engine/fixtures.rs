//! Product rows written through `koloda`'s repo functions, so capture records them as the app would.

use std::collections::HashMap;

use koloda::app::error::AppError;
use koloda::app::init::{SeedData, SeedSettings};
use koloda::app::secrets::SecretStore;
use koloda::domain::algorithms::InsertAlgorithmData;
use koloda::domain::attachments::AddAttachmentData;
use koloda::domain::cards::UpdateCardProgress;
use koloda::domain::decks::{Deck, InsertDeckData, UpdateDeckData, UpdateDeckValues};
use koloda::domain::entries::{
    DeleteEntriesData, EntryContent, EntryContentField, InsertEntryData, UpdateEntryData, UpdateEntryValues,
};
use koloda::domain::lessons::LessonResultData;
use koloda::domain::reviews::InsertReviewData;
use koloda::domain::templates::{
    InsertTemplateData, TemplateContent, TemplateField, TemplateLayout, TemplateLayoutItem, UpdateTemplateData,
    UpdateTemplateValues,
};
use koloda::repo::attachments::{add_attachment, attachment_file_path};
use koloda::repo::sync::repair::Starter;
use koloda::repo::{algorithms, cards, decks, entries, lessons, templates};
use koloda_sync_proto::payload::{CardCreate, CardScheduling, EntryCreate, Payload, Review};
use serde_json::json;

use crate::common::{system_ms, Device};

pub const FRONT: &str = "01900000-0000-7000-8000-000000000001";
pub const BACK: &str = "01900000-0000-7000-8000-000000000002";
/// The one layout of the fixture template.
pub const LAYOUT: &str = "01900000-0000-7000-8000-0000000000a1";

/// FSRS-7 weights unlike the fixture's, as an optimizer might fit them.
const OTHER_WEIGHTS: &str = "0.1104, 2.2395, 3.9221, 11.7841, 6.1686, 0.6457, 3.6807, 1.9795, 0, 1.3826, \
                             0.7024, 0.5999, 0.8146, 0.6398, 1, 1.3207, 0.6707, 3.8668, 0.4416, 0.0934, 1.8631, \
                             0.6162, 1.0869, 0.1567, 0.0801, 0.2421, 0.9464, 0.1433, 0.7145, 0, 0.5667, 0.3734, \
                             0.5333, 0.3048";

const DAY_MS: i64 = 24 * 60 * 60 * 1000;

/// Forgets the device's token, as on a phone set up from another one, which cannot decrypt the other's secrets.
pub fn lose_token(device: &Device) {
    let id = device.state().expect("the device is enrolled").device_id;
    device
        .secrets
        .remove(&format!("sync.token.{id}"))
        .expect("the token is removed");
}

/// The content of an entry with `front` on its front and "answer" on its back.
pub fn entry_content(front: &str) -> EntryContent {
    HashMap::from([
        (
            FRONT.to_string(),
            EntryContentField {
                text: front.to_string(),
            },
        ),
        (
            BACK.to_string(),
            EntryContentField {
                text: "answer".to_string(),
            },
        ),
    ])
}

/// A raw client's entry with its one card, as `(id, parent, payload)` writes in push order, and the card's id.
pub fn raw_entry_with_card(deck: &str, template: &str, now: i64) -> (String, Vec<(String, Option<String>, Payload)>) {
    let (entry, card) = (uuid::Uuid::now_v7().to_string(), uuid::Uuid::now_v7().to_string());
    let entry_create = Payload::EntryCreate(EntryCreate {
        deck_id: deck.to_string(),
        template_id: template.to_string(),
        source_id: None,
        content: format!(r#"{{"{FRONT}":{{"text":"from the raw client"}}}}"#),
        created_at: now,
        initial_product_ts: std::collections::BTreeMap::new(),
        legacy_product_ts_floor: None,
    });
    let card_create = Payload::CardCreate(CardCreate {
        entry_id: entry.clone(),
        layout_id: LAYOUT.to_string(),
        cloze_number: 0,
        scheduling: CardScheduling {
            state: 0,
            due_at: None,
            stability: 0.0,
            stability_fast: 0.0,
            difficulty: 0.0,
            scheduled_days: 0.0,
            learning_steps: 0,
            reps: 0,
            lapses: 0,
            last_reviewed_at: None,
        },
        created_at: now,
        initial_product_ts: std::collections::BTreeMap::new(),
        legacy_product_ts_floor: None,
    });
    let writes = vec![
        (entry.clone(), Some(deck.to_string()), entry_create),
        (card.clone(), Some(entry), card_create),
    ];
    (card, writes)
}

/// An algorithm, a template, a deck on both, and one card.
pub struct Library {
    pub algorithm: String,
    pub template: String,
    pub deck: String,
    pub card: String,
}

/// A PNG of `len` bytes whose body zstd cannot shrink, so its size on the wire is its size.
pub fn png(seed: u64, len: usize) -> AddAttachmentData {
    media(b"\x89PNG\r\n\x1a\n", seed, len)
}

/// An SVG root in the SVG namespace, then seeded noise.
pub fn svg(seed: u64, len: usize) -> AddAttachmentData {
    media(b"<svg xmlns=\"http://www.w3.org/2000/svg\">", seed, len)
}

/// An EBML header naming `webm`, then seeded noise.
pub fn webm(seed: u64, len: usize) -> AddAttachmentData {
    let mut header = vec![0x1a, 0x45, 0xdf, 0xa3, 0x8b, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84];
    header.extend_from_slice(b"webm");
    header.extend_from_slice(&[0x18, 0x53, 0x80, 0x67]);
    media(&header, seed, len)
}

fn media(header: &[u8], seed: u64, len: usize) -> AddAttachmentData {
    let mut bytes = header.to_vec();
    let mut state = seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1;
    while bytes.len() < len {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        bytes.extend(state.to_le_bytes());
    }
    bytes.truncate(len);
    AddAttachmentData {
        bytes,
        width: None,
        height: None,
    }
}

/// Card text that links each image.
pub fn links(ids: &[&str]) -> String {
    ids.iter()
        .map(|id| format!("![x](attachment:{id})"))
        .collect::<Vec<_>>()
        .join(" ")
}

/// A `Good` review of a new card, as another device's grade pushes it.
pub fn review(card: &str, now: i64) -> Payload {
    Payload::Review(Review {
        card_id: card.to_string(),
        rating: 3,
        state: 1,
        due_at: now + 600_000,
        last_reviewed_at: None,
        reviewed_at: now + 600_000,
        stability: 1.0,
        stability_fast: 0.0,
        difficulty: 5.0,
        scheduled_days: 0.0,
        learning_steps: 1,
        time: 10,
        is_ignored: false,
        created_at: now,
    })
}

pub fn starter() -> Starter {
    Starter {
        algorithm: algorithm_data("Starter"),
        template: template_data("Starter"),
    }
}

/// First-run content for a file that starts fresh: the seed rows and settings with a daily total of `total`.
pub fn seed_data(total: u32) -> SeedData {
    SeedData {
        algorithm: algorithm_data("Simple"),
        template: template_data("Basic"),
        settings: SeedSettings {
            learning: learning(total),
            ..seed_settings()
        },
    }
}

/// First-run settings for a blank joiner; `seed_joiner` points the learning defaults at the seed ids.
pub fn seed_settings() -> SeedSettings {
    SeedSettings {
        interface: json!({
            "language": "en",
            "scheme": "system",
            "lightTheme": "github-light",
            "darkTheme": "github-dark",
            "motion": "system",
        }),
        learning: learning(100),
        hotkeys: json!({
            "ui": { "focusNext": ["Alt+J"], "focusPrev": ["Alt+K"], "nextTab": ["J"], "prevTab": ["K"] },
            "navigation": {
                "dashboard": ["H"],
                "decks": ["D"],
                "algorithms": ["P"],
                "templates": ["T"],
                "settings": ["Mod+,"],
            },
            "grades": { "again": ["1"], "hard": ["2"], "normal": ["3"], "easy": ["4"] },
        }),
    }
}

fn learning(total: u32) -> serde_json::Value {
    json!({
        "defaults": { "algorithm": "unset", "template": "unset" },
        "dailyLimits": {
            "total": total,
            "untouched": { "value": 20, "counts": true },
            "learn": { "value": 30, "counts": true },
            "review": { "value": 50, "counts": true },
        },
        "dayStartsAt": "04:00",
        "learnAheadLimit": [4, 0],
    })
}

pub fn algorithm_data(title: &str) -> InsertAlgorithmData {
    InsertAlgorithmData {
        title: title.to_string(),
        content: serde_json::from_value(json!({
            "type": "fsrs",
            "retention": 90.0,
            "weights": "0.2,2.3,4,12,6.2,0.65,3.7,2,0.01,1.4,0.7,0.6,0.8,0.64,1,1.32,0.67,3.87,0.44,0.09,1.86,0.62,1.09,0.16,0.08,0.24,0.95,0.14,0.71,0.01,0.57,0.37,0.53,0.3",
            "isFuzzEnabled": true,
            "learningSteps": [[10, "m"], [1, "d"]],
            "relearningSteps": [[10, "m"]],
            "maximumInterval": 36500,
        }))
        .expect("valid FSRS parameters"),
    }
}

pub fn template_data(title: &str) -> InsertTemplateData {
    InsertTemplateData {
        title: title.to_string(),
        content: template_content(),
    }
}

fn template_content() -> TemplateContent {
    TemplateContent {
        fields: vec![
            TemplateField {
                id: FRONT.to_string(),
                title: "Front".to_string(),
                field_type: "text".to_string(),
                is_required: true,
            },
            TemplateField {
                id: BACK.to_string(),
                title: "Back".to_string(),
                field_type: "text".to_string(),
                is_required: false,
            },
        ],
        layouts: vec![TemplateLayout {
            id: LAYOUT.to_string(),
            title: "Card 1".to_string(),
            items: vec![
                TemplateLayoutItem {
                    field: FRONT.to_string(),
                    operation: "display".to_string(),
                },
                TemplateLayoutItem {
                    field: BACK.to_string(),
                    operation: "reveal".to_string(),
                },
            ],
        }],
    }
}

impl Device {
    /// The bytes of the attachment's stored file, or `None` while the device holds none.
    pub fn file(&self, id: &str) -> Option<Vec<u8>> {
        attachment_file_path(&self.db, id)
            .expect("the file path reads")
            .map(|path| std::fs::read(path).expect("the file reads"))
    }

    pub fn add_image(&self, seed: u64, len: usize) -> String {
        add_attachment(&self.db, png(seed, len))
            .expect("the image is stored")
            .id
    }

    /// Stores `len` bytes of SVG, which the media routes alone carry.
    pub fn add_svg(&self, seed: u64, len: usize) -> String {
        add_attachment(&self.db, svg(seed, len)).expect("the svg is stored").id
    }

    /// Stores `len` bytes of WebM video, which the media routes carry.
    pub fn add_video(&self, seed: u64, len: usize) -> String {
        add_attachment(&self.db, webm(seed, len))
            .expect("the video is stored")
            .id
    }

    pub fn add_algorithm(&self, title: &str) -> String {
        algorithms::add_algorithm(&self.db, algorithm_data(title))
            .expect("algorithm is created")
            .id
    }

    /// Adds an algorithm whose weights differ from those of `add_algorithm`.
    pub fn add_other_algorithm(&self, title: &str) -> String {
        let mut data = algorithm_data(title);
        data.content.weights = OTHER_WEIGHTS.to_string();
        algorithms::add_algorithm(&self.db, data)
            .expect("algorithm is created")
            .id
    }

    pub fn add_template(&self, title: &str) -> String {
        templates::add_template(&self.db, template_data(title))
            .expect("template is created")
            .id
    }

    pub fn add_deck(&self, algorithm: &str, template: &str, title: &str) -> String {
        decks::add_deck(
            &self.db,
            InsertDeckData {
                title: title.to_string(),
                algorithm_id: algorithm.to_string(),
                template_id: template.to_string(),
                parent_id: None,
            },
        )
        .expect("deck is created")
        .id
    }

    /// Adds an entry on the one-layout fixture template and returns its one card's id.
    pub fn add_card(&self, deck: &str, template: &str, front: &str) -> String {
        let entry = entries::add_entry(
            &self.db,
            InsertEntryData {
                deck_id: deck.to_string(),
                template_id: template.to_string(),
                content: entry_content(front),
                source_id: None,
                tags: None,
            },
        )
        .expect("entry is created");
        self.text(&format!("SELECT id FROM cards WHERE entry_id = '{}'", entry.id))
    }

    /// Adds `count` entries, one card each, to a deck in one commit, as an import does.
    pub fn add_cards(&self, deck: &str, template: &str, count: usize) {
        let items = (0..count)
            .map(|index| InsertEntryData {
                deck_id: deck.to_string(),
                template_id: template.to_string(),
                content: entry_content(&format!("card {index}")),
                source_id: None,
                tags: None,
            })
            .collect();
        entries::add_entries(&self.db, items).expect("entries are added");
    }

    /// The id of card `card`'s entry.
    pub fn card_entry(&self, card: &str) -> String {
        self.text(&format!("SELECT entry_id FROM cards WHERE id = '{card}'"))
    }

    /// Sets the front of card `card`'s entry, as editing a card in the app does.
    pub fn edit_card(&self, card: &str, front: &str) {
        entries::update_entry(
            &self.db,
            UpdateEntryData {
                id: self.card_entry(card),
                values: UpdateEntryValues {
                    content: entry_content(front),
                    tags: None,
                },
            },
        )
        .expect("the entry is edited");
    }

    /// Deletes card `card`'s entry with its cards, as deleting a card in the app does.
    pub fn delete_card(&self, card: &str) {
        entries::delete_entries(
            &self.db,
            DeleteEntriesData {
                ids: vec![self.card_entry(card)],
            },
        )
        .expect("the entry is deleted");
    }

    /// The table's ids in order, joined, to compare two files.
    pub fn ids(&self, table: &str) -> String {
        self.text(&format!(
            "SELECT COALESCE(group_concat(id), '') FROM (SELECT id FROM {table} ORDER BY id)"
        ))
    }

    pub fn library(&self) -> Library {
        let algorithm = self.add_algorithm("FSRS");
        let template = self.add_template("Basic");
        let deck = self.add_deck(&algorithm, &template, "Spanish");
        let card = self.add_card(&deck, &template, "hola");
        Library {
            algorithm,
            template,
            deck,
            card,
        }
    }

    pub fn update_deck(&self, deck: &str, title: &str, algorithm: &str, template: &str) {
        decks::update_deck(
            &self.db,
            UpdateDeckData {
                id: deck.to_string(),
                values: UpdateDeckValues {
                    title: title.to_string(),
                    algorithm_id: algorithm.to_string(),
                    template_id: template.to_string(),
                    notes: None,
                    description: None,
                    parent_id: None,
                },
            },
        )
        .expect("deck is updated");
    }

    pub fn move_deck(&self, deck: &str, parent: &str) {
        let current = self.deck(deck).expect("the deck exists");
        decks::update_deck(
            &self.db,
            UpdateDeckData {
                id: deck.to_string(),
                values: UpdateDeckValues {
                    title: current.title,
                    algorithm_id: current.algorithm_id,
                    template_id: current.template_id,
                    notes: current.notes,
                    description: current.description,
                    parent_id: Some(Some(parent.to_string())),
                },
            },
        )
        .expect("the deck moves");
    }

    pub fn rename_template(&self, template: &str, title: &str) {
        templates::update_template(
            &self.db,
            UpdateTemplateData {
                id: template.to_string(),
                values: UpdateTemplateValues {
                    title: title.to_string(),
                    content: template_content(),
                    notes: None,
                },
            },
        )
        .expect("template is updated");
    }

    /// Grades a new card `Good`, as a lesson submits it: its scheduling and one review in one commit.
    pub fn grade(&self, card: &str) {
        let now = i64::try_from(system_ms()).expect("now fits");
        let due_at = now + 600_000;
        lessons::submit_lesson_result(
            &self.db,
            LessonResultData {
                card: UpdateCardProgress {
                    id: card.to_string(),
                    state: 1,
                    due_at,
                    stability: 1.0,
                    stability_fast: 0.0,
                    difficulty: 5.0,
                    scheduled_days: 0.0,
                    learning_steps: 1,
                    reps: 1,
                    lapses: 0,
                    last_reviewed_at: Some(now),
                },
                review: InsertReviewData {
                    card_id: card.to_string(),
                    rating: 3,
                    state: 1,
                    due_at,
                    last_reviewed_at: self.last_reviewed_at(card),
                    reviewed_at: due_at,
                    stability: 1.0,
                    stability_fast: 0.0,
                    difficulty: 5.0,
                    scheduled_days: 0.0,
                    learning_steps: 1,
                    time: 10,
                    is_ignored: false,
                },
            },
        )
        .expect("the grade is saved");
    }

    pub fn card_front(&self, card: &str) -> String {
        self.text(&format!(
            r#"
            SELECT json_extract(e.content, '$."{FRONT}".text')
            FROM cards c JOIN entries e ON e.id = c.entry_id
            WHERE c.id = '{card}'
            "#
        ))
    }

    /// Grades `card` Good for the `reps`th time, `at` ms from now, from the state it is in.
    pub fn grade_at(&self, card: &str, reps: i32, at: i64) {
        let now = i64::try_from(system_ms()).expect("now fits") + at;
        self.grade_loaded(card, reps, now, self.last_reviewed_at(card))
            .expect("the grade is saved");
    }

    /// Grades `card` at `now`, in a lesson that loaded it when its last review was at `last_reviewed_at`.
    pub fn grade_loaded(&self, card: &str, reps: i32, now: i64, last_reviewed_at: Option<i64>) -> Result<(), AppError> {
        let due_at = now + i64::from(reps) * 10 * DAY_MS;
        lessons::submit_lesson_result(
            &self.db,
            LessonResultData {
                card: UpdateCardProgress {
                    id: card.to_string(),
                    state: 2,
                    due_at,
                    stability: 3.0 + f64::from(reps),
                    stability_fast: 1.0,
                    difficulty: 5.0,
                    scheduled_days: 10.0,
                    learning_steps: 0,
                    reps,
                    lapses: 0,
                    last_reviewed_at: Some(now),
                },
                review: InsertReviewData {
                    card_id: card.to_string(),
                    rating: 3,
                    state: if reps == 1 { 0 } else { 2 },
                    due_at: now,
                    last_reviewed_at,
                    reviewed_at: now,
                    stability: 0.0,
                    stability_fast: 0.0,
                    difficulty: 0.0,
                    scheduled_days: 0.0,
                    learning_steps: 0,
                    time: 10,
                    is_ignored: false,
                },
            },
        )
    }

    pub fn last_reviewed_at(&self, card: &str) -> Option<i64> {
        cards::get_card(&self.db, card)
            .expect("card reads")
            .and_then(|card| card.last_reviewed_at)
    }

    pub fn reviews(&self, card: &str) -> i64 {
        self.count(&format!("SELECT COUNT(*) FROM reviews WHERE card_id = '{card}'"))
    }

    pub fn learning_defaults(&self) -> (String, String) {
        let default = |key: &str| {
            self.text(&format!(
                "SELECT json_extract(content, '$.defaults.{key}') FROM settings WHERE name = 'learning'"
            ))
        };
        (default("algorithm"), default("template"))
    }

    pub fn deck(&self, id: &str) -> Option<Deck> {
        decks::get_deck(&self.db, id).expect("deck reads")
    }

    pub fn has_card(&self, id: &str) -> bool {
        cards::get_card(&self.db, id).expect("card reads").is_some()
    }
}
