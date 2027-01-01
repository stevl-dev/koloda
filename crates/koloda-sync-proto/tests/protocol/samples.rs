//! One sample payload per registry group plus deletes, at every schema of its kind that has it, with fixed ids and
//! stamps. A sample at a schema above the first is named `<kind>.<group>@<schema>`.

use koloda_sync_proto::hlc::{DeviceId, Hlc, Stamp};
use koloda_sync_proto::payload::{
    AlgorithmRevision, CardCreate, CardReset, CardScheduling, CardSuspended, DeckAlgorithm, DeckCreate,
    DeckDescription, DeckParent, DeckTemplate, DefaultAlgorithm, DefaultTemplate, Delete, DocumentCreate, EntryContent,
    EntryCreate, EntryTags, InitialProductTs, JsonContent, Notes, Payload, Review, Seal, SettingValue, Title,
};
use koloda_sync_proto::registry::{Kind, FIRST_SCHEMA};

pub const DECK_ID: &str = "01920000-0000-7000-8000-000000000001";
pub const CARD_ID: &str = "01920000-0000-7000-8000-000000000002";
pub const TEMPLATE_ID: &str = "01920000-0000-7000-8000-000000000003";
pub const ALGORITHM_ID: &str = "01920000-0000-7000-8000-000000000004";
pub const ENTRY_ID: &str = "01920000-0000-7000-8000-000000000006";
pub const LAYOUT_ID: &str = "01920000-0000-7000-8000-000000000007";
pub const SOURCE_ID: &str = "anki:1234567890";
pub const ATTACHMENT_A: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
pub const ATTACHMENT_B: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

pub struct Sample {
    pub name: &'static str,
    pub seal: Seal,
    pub payload: Payload,
}

pub fn stamp() -> Stamp {
    Stamp {
        hlc: Hlc::new(1_727_000_000_000, 2).expect("sample stamp fits in 48 bits"),
        device: DeviceId([0x11; 16]),
    }
}

pub fn seal_for(id: &str, parent: Option<&str>) -> Seal {
    Seal {
        id: id.to_string(),
        parent: parent.map(str::to_string),
        stamp: stamp(),
        commit_id: [0x22; 16],
        schema: FIRST_SCHEMA,
    }
}

pub fn scheduling() -> CardScheduling {
    CardScheduling {
        state: 2,
        due_at: Some(1_727_100_000_000),
        stability: 12.5,
        stability_fast: 3.25,
        difficulty: 4.75,
        scheduled_days: 0.5,
        learning_steps: 1,
        reps: 3,
        lapses: 1,
        last_reviewed_at: Some(1_726_900_000_000),
    }
}

pub fn entry_content_text() -> String {
    format!(r#"{{"front":{{"text":"![cat](attachment:{ATTACHMENT_B}) and ![dog](attachment:{ATTACHMENT_A})"}}}}"#)
}

fn document_create(content: &str) -> DocumentCreate {
    DocumentCreate {
        title: "Basic".to_string(),
        notes: Some("For vocabulary".to_string()),
        content: content.to_string(),
        created_at: 1_726_000_000_000,
        initial_product_ts: InitialProductTs::new(),
        legacy_product_ts_floor: None,
    }
}

pub fn samples() -> Vec<Sample> {
    let title = || Title {
        title: "Spanish".to_string(),
        updated_at: Some(1_727_000_000_000),
    };
    let notes = || Notes {
        notes: None,
        updated_at: Some(1_727_000_000_000),
    };
    let sample = |name, id: &str, parent: Option<&str>, payload| Sample {
        name,
        seal: seal_for(id, parent),
        payload,
    };
    let deck = |name, schema, payload| Sample {
        name,
        seal: Seal {
            schema,
            ..seal_for(DECK_ID, None)
        },
        payload,
    };
    let deck_create = || {
        Payload::DeckCreate(DeckCreate {
            title: "Spanish".to_string(),
            notes: None,
            created_at: 1_726_000_000_000,
            initial_product_ts: InitialProductTs::new(),
            legacy_product_ts_floor: None,
        })
    };
    let deck_algorithm = || {
        Payload::DeckAlgorithm(DeckAlgorithm {
            algorithm_id: ALGORITHM_ID.to_string(),
            updated_at: None,
        })
    };
    let deck_template = || {
        Payload::DeckTemplate(DeckTemplate {
            template_id: TEMPLATE_ID.to_string(),
            updated_at: None,
        })
    };
    let entry = |name, parent: Option<&str>, schema, payload| Sample {
        name,
        seal: Seal {
            schema,
            ..seal_for(ENTRY_ID, parent)
        },
        payload,
    };
    let card = |name, parent: Option<&str>, schema, payload| Sample {
        name,
        seal: Seal {
            schema,
            ..seal_for(CARD_ID, parent)
        },
        payload,
    };
    let card_create = || {
        Payload::CardCreate(CardCreate {
            entry_id: ENTRY_ID.to_string(),
            layout_id: LAYOUT_ID.to_string(),
            cloze_number: 2,
            scheduling: scheduling(),
            created_at: 1_726_000_000_000,
            initial_product_ts: InitialProductTs::new(),
            legacy_product_ts_floor: Some(1_726_400_000_000),
        })
    };
    let card_reset = || {
        Payload::CardReset(CardReset {
            wall_ms: 1_727_000_000_000,
        })
    };
    let entry_create = || {
        Payload::EntryCreate(EntryCreate {
            deck_id: DECK_ID.to_string(),
            template_id: TEMPLATE_ID.to_string(),
            source_id: Some(SOURCE_ID.to_string()),
            content: entry_content_text(),
            created_at: 1_726_000_000_000,
            initial_product_ts: InitialProductTs::from([("content".to_string(), 1_726_500_000_000)]),
            legacy_product_ts_floor: Some(1_726_400_000_000),
        })
    };
    let entry_content = || {
        Payload::EntryContent(EntryContent {
            content: entry_content_text(),
            updated_at: Some(1_727_000_000_000),
        })
    };
    vec![
        entry("entries.create", None, 1, entry_create()),
        entry("entries.content", Some(DECK_ID), 1, entry_content()),
        entry("entries.delete", Some(DECK_ID), 1, delete(Kind::Entries, None)),
        entry("entries.create@2", None, 2, entry_create()),
        entry("entries.content@2", Some(DECK_ID), 2, entry_content()),
        entry(
            "entries.tags@2",
            Some(DECK_ID),
            2,
            Payload::EntryTags(EntryTags {
                tags: r#"["japanese::grammar","verbs"]"#.to_string(),
            }),
        ),
        entry("entries.delete@2", Some(DECK_ID), 2, delete(Kind::Entries, None)),
        card("cards.create", None, 1, card_create()),
        card(
            "cards.scheduling",
            Some(ENTRY_ID),
            1,
            Payload::CardScheduling(scheduling()),
        ),
        card("cards.reset", Some(ENTRY_ID), 1, card_reset()),
        card("cards.delete", Some(ENTRY_ID), 1, delete(Kind::Cards, None)),
        card("cards.create@2", None, 2, card_create()),
        card(
            "cards.scheduling@2",
            Some(ENTRY_ID),
            2,
            Payload::CardScheduling(scheduling()),
        ),
        card("cards.reset@2", Some(ENTRY_ID), 2, card_reset()),
        card(
            "cards.suspended@2",
            Some(ENTRY_ID),
            2,
            Payload::CardSuspended(CardSuspended { is_suspended: true }),
        ),
        card("cards.delete@2", Some(ENTRY_ID), 2, delete(Kind::Cards, None)),
        sample(
            "reviews.row",
            "01920000-0000-7000-8000-000000000005",
            None,
            Payload::Review(Review {
                card_id: CARD_ID.to_string(),
                rating: 3,
                state: 2,
                due_at: 1_727_100_000_000,
                last_reviewed_at: Some(1_726_900_000_000),
                reviewed_at: 1_727_050_000_000,
                stability: 12.5,
                stability_fast: 3.25,
                difficulty: 4.75,
                scheduled_days: 0.5,
                learning_steps: 0,
                time: 4_200,
                is_ignored: false,
                created_at: 1_727_000_000_000,
            }),
        ),
        deck("decks.create", 1, deck_create()),
        deck("decks.title", 1, Payload::DeckTitle(title())),
        deck("decks.notes", 1, Payload::DeckNotes(notes())),
        deck("decks.algorithm", 1, deck_algorithm()),
        deck("decks.template", 1, deck_template()),
        deck("decks.delete", 1, delete(Kind::Decks, None)),
        deck("decks.create@2", 2, deck_create()),
        deck("decks.title@2", 2, Payload::DeckTitle(title())),
        deck("decks.notes@2", 2, Payload::DeckNotes(notes())),
        deck("decks.algorithm@2", 2, deck_algorithm()),
        deck("decks.template@2", 2, deck_template()),
        deck(
            "decks.parent@2",
            2,
            Payload::DeckParent(DeckParent {
                parent_id: Some(DECK_ID.to_string()),
                updated_at: Some(1_727_000_000_000),
            }),
        ),
        deck("decks.delete@2", 2, delete(Kind::Decks, None)),
        deck("decks.create@3", 3, deck_create()),
        deck("decks.title@3", 3, Payload::DeckTitle(title())),
        deck("decks.notes@3", 3, Payload::DeckNotes(notes())),
        deck("decks.algorithm@3", 3, deck_algorithm()),
        deck("decks.template@3", 3, deck_template()),
        deck(
            "decks.parent@3",
            3,
            Payload::DeckParent(DeckParent {
                parent_id: Some(DECK_ID.to_string()),
                updated_at: Some(1_727_000_000_000),
            }),
        ),
        deck(
            "decks.description@3",
            3,
            Payload::DeckDescription(DeckDescription {
                description: Some("From **the author**".to_string()),
                updated_at: Some(1_727_000_000_000),
            }),
        ),
        deck("decks.delete@3", 3, delete(Kind::Decks, None)),
        sample(
            "templates.create",
            TEMPLATE_ID,
            None,
            Payload::TemplateCreate(document_create(r#"{"fields":[],"layout":[]}"#)),
        ),
        sample("templates.title", TEMPLATE_ID, None, Payload::TemplateTitle(title())),
        sample("templates.notes", TEMPLATE_ID, None, Payload::TemplateNotes(notes())),
        sample(
            "templates.structure",
            TEMPLATE_ID,
            None,
            Payload::TemplateStructure(JsonContent {
                content: r#"{"fields":[{"id":"f1"}],"layout":[]}"#.to_string(),
                updated_at: Some(1_727_000_000_000),
            }),
        ),
        sample("templates.delete", TEMPLATE_ID, None, delete(Kind::Templates, None)),
        sample(
            "algorithms.create",
            ALGORITHM_ID,
            None,
            Payload::AlgorithmCreate(document_create(r#"{"retention":90}"#)),
        ),
        sample("algorithms.title", ALGORITHM_ID, None, Payload::AlgorithmTitle(title())),
        sample("algorithms.notes", ALGORITHM_ID, None, Payload::AlgorithmNotes(notes())),
        sample(
            "algorithms.content",
            ALGORITHM_ID,
            None,
            Payload::AlgorithmContent(JsonContent {
                content: r#"{"retention":85}"#.to_string(),
                updated_at: Some(1_727_000_000_000),
            }),
        ),
        sample(
            "algorithms.delete",
            ALGORITHM_ID,
            None,
            delete(Kind::Algorithms, Some("01a08376-dc00-7001-8000-000000000100")),
        ),
        sample(
            "algorithm_revisions.row",
            "01920000-0000-7000-8000-000000000006",
            None,
            Payload::AlgorithmRevision(AlgorithmRevision {
                algorithm_id: ALGORITHM_ID.to_string(),
                content: r#"{"retention":85}"#.to_string(),
                actor: r#"{"kind":"user"}"#.to_string(),
                created_at: 1_727_000_000_000,
            }),
        ),
        sample(
            "settings.learning.defaults.algorithm",
            "learning",
            None,
            Payload::LearningDefaultAlgorithm(DefaultAlgorithm {
                algorithm_id: ALGORITHM_ID.to_string(),
            }),
        ),
        sample(
            "settings.learning.defaults.template",
            "learning",
            None,
            Payload::LearningDefaultTemplate(DefaultTemplate {
                template_id: TEMPLATE_ID.to_string(),
            }),
        ),
        sample(
            "settings.learning.dailyLimits",
            "learning",
            None,
            Payload::LearningDailyLimits(setting(r#"{"total":200}"#)),
        ),
        sample(
            "settings.learning.dayStartsAt",
            "learning",
            None,
            Payload::LearningDayStartsAt(setting(r#""05:00""#)),
        ),
        sample(
            "settings.learning.learnAheadLimit",
            "learning",
            None,
            Payload::LearningLearnAheadLimit(setting("[0,30]")),
        ),
        sample(
            "settings.learning.typedAnswer",
            "learning",
            None,
            Payload::LearningTypedAnswer(setting(
                r#"{"diff":"character","matchCase":false,"matchAccents":true,"matchPunctuation":true,"matchInnerWhitespace":true}"#,
            )),
        ),
    ]
}

fn delete(kind: Kind, successor: Option<&str>) -> Payload {
    Payload::Delete {
        kind,
        delete: Delete {
            successor: successor.map(str::to_string),
        },
    }
}

fn setting(value: &str) -> SettingValue {
    SettingValue {
        value: value.to_string(),
    }
}
