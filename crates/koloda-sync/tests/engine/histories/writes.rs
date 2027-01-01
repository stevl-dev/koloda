//! The random generator, and one random product write.

use koloda::app::db::Database;
use koloda::domain::algorithms::{
    DeleteAlgorithmData, InsertAlgorithmData, UpdateAlgorithmData, UpdateAlgorithmValues,
};
use koloda::domain::cards::{
    CardDueDate, ResetCardsProgressData, SetCardsDueDateData, SetCardsSuspendedData, UpdateCardProgress,
};
use koloda::domain::decks::{DeleteDeckData, InsertDeckData, UpdateDeckData, UpdateDeckValues};
use koloda::domain::entries::{
    DeleteEntriesData, InsertEntryData, UpdateEntriesTagsData, UpdateEntryData, UpdateEntryValues,
};
use koloda::domain::lessons::LessonResultData;
use koloda::domain::reviews::InsertReviewData;
use koloda::domain::settings::SettingsName;
use koloda::domain::templates::{DeleteTemplateData, UpdateTemplateData, UpdateTemplateValues};
use koloda::repo::{algorithms, cards, decks, entries, lessons, settings, templates};
use serde_json::json;

use crate::common::system_ms;
use crate::fixtures::{algorithm_data, entry_content, template_data};

const WEIGHTS: [&str; 2] = [
    "0.2,2.3,4,12,6.2,0.65,3.7,2,0.01,1.4,0.7,0.6,0.8,0.64,1,1.32,0.67,3.87,0.44,0.09,1.86,0.62,1.09,0.16,0.08,0.24,0.95,0.14,0.71,0.01,0.57,0.37,0.53,0.3",
    "0.1104, 2.2395, 3.9221, 11.7841, 6.1686, 0.6457, 3.6807, 1.9795, 0, 1.3826, 0.7024, 0.5999, 0.8146, 0.6398, 1, 1.3207, 0.6707, 3.8668, 0.4416, 0.0934, 1.8631, 0.6162, 1.0869, 0.1567, 0.0801, 0.2421, 0.9464, 0.1433, 0.7145, 0, 0.5667, 0.3734, 0.5333, 0.3048",
];

/// Xorshift: a seed alone replays the steps of a history, with no dependency whose next version could draw other
/// numbers.
#[derive(Clone)]
pub struct Rng(u64);

impl Rng {
    pub fn new(seed: u64) -> Rng {
        Rng(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1)
    }

    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0.wrapping_mul(0x2545_f491_4f6c_dd1d) >> 16
    }

    pub fn below(&mut self, bound: usize) -> usize {
        usize::try_from(self.next()).expect("fits") % bound
    }

    pub fn chance(&mut self, percent: usize) -> bool {
        self.below(100) < percent
    }

    pub fn pick<'a, T>(&mut self, items: &'a [T]) -> &'a T {
        items.get(self.below(items.len())).expect("something to pick")
    }

    /// A generator for one write. This one moves on by a single draw however many the write takes.
    pub fn split(&mut self) -> Rng {
        let split = self.clone();
        self.next();
        split
    }
}

pub fn ids(db: &Database, sql: &str) -> Vec<String> {
    db.with_conn(|conn| {
        Ok(conn
            .prepare(sql)?
            .query_map([], |row| row.get(0))?
            .collect::<Result<Vec<String>, _>>()?)
    })
    .expect("ids read")
}

fn any(db: &Database, rng: &mut Rng, sql: &str) -> Option<String> {
    let ids = ids(db, sql);
    (!ids.is_empty()).then(|| rng.pick(&ids).clone())
}

/// One product write through the repo functions the app calls, and what it was: `None` when its table was empty. A
/// write that a product rule refuses changes nothing.
///
/// WHY: the order of the draws is part of what a seed means, so a change here makes every known seed another history.
pub fn write(db: &Database, rng: &mut Rng, name: &str) -> Option<String> {
    let algorithm = |rng: &mut Rng| any(db, rng, "SELECT id FROM algorithms");
    let template = |rng: &mut Rng| any(db, rng, "SELECT id FROM templates");
    let deck = |rng: &mut Rng| any(db, rng, "SELECT id FROM decks");
    let entry = |rng: &mut Rng| any(db, rng, "SELECT id FROM entries");
    let tags = |rng: &mut Rng| -> Vec<String> {
        ["verbs", "nouns", "travel"]
            .iter()
            .filter(|_| rng.chance(40))
            .map(ToString::to_string)
            .collect()
    };
    let title = format!("{name}-{}", rng.below(10_000));
    let (op, result) = match rng.below(100) {
        0..=4 => {
            let mut data: InsertAlgorithmData = algorithm_data(&title);
            data.content.weights = rng.pick(&WEIGHTS).to_string();
            ("add algorithm", algorithms::add_algorithm(db, data).map(|_| ()))
        }
        5..=9 => {
            let id = algorithm(rng)?;
            let mut content = algorithm_data(&title).content;
            content.weights = rng.pick(&WEIGHTS).to_string();
            (
                "update algorithm",
                algorithms::update_algorithm(
                    db,
                    UpdateAlgorithmData {
                        id,
                        values: UpdateAlgorithmValues {
                            title,
                            content,
                            notes: rng.chance(30).then(|| "note".to_string()),
                        },
                    },
                )
                .map(|_| ()),
            )
        }
        10..=13 => {
            let (id, successor_id) = (algorithm(rng)?, algorithm(rng));
            (
                "delete algorithm",
                algorithms::delete_algorithm(db, DeleteAlgorithmData { id, successor_id }),
            )
        }
        14..=17 => (
            "add template",
            templates::add_template(db, template_data(&title)).map(|_| ()),
        ),
        18..=20 => {
            let id = template(rng)?;
            (
                "update template",
                templates::update_template(
                    db,
                    UpdateTemplateData {
                        id,
                        values: UpdateTemplateValues {
                            title: title.clone(),
                            content: template_data(&title).content,
                            notes: None,
                        },
                    },
                )
                .map(|_| ()),
            )
        }
        21..=24 => {
            let id = template(rng)?;
            (
                "delete template",
                templates::delete_template(db, DeleteTemplateData { id }),
            )
        }
        25..=31 => {
            let data = InsertDeckData {
                title,
                algorithm_id: algorithm(rng)?,
                template_id: template(rng)?,
                parent_id: if rng.chance(30) { deck(rng) } else { None },
            };
            ("add deck", decks::add_deck(db, data).map(|_| ()))
        }
        32..=45 => {
            let id = deck(rng)?;
            let held = decks::get_deck(db, &id).expect("deck reads")?;
            let values = UpdateDeckValues {
                title: if rng.chance(40) { title } else { held.title },
                algorithm_id: if rng.chance(40) {
                    algorithm(rng)?
                } else {
                    held.algorithm_id
                },
                template_id: if rng.chance(30) {
                    template(rng)?
                } else {
                    held.template_id
                },
                notes: if rng.chance(20) {
                    Some("note".to_string())
                } else {
                    held.notes
                },
                description: if rng.chance(20) {
                    Some("description".to_string())
                } else {
                    held.description
                },
                parent_id: rng.chance(30).then(|| if rng.chance(50) { deck(rng) } else { None }),
            };
            (
                "update deck",
                decks::update_deck(db, UpdateDeckData { id, values }).map(|_| ()),
            )
        }
        46..=48 => {
            let id = deck(rng)?;
            ("delete deck", decks::delete_deck(db, DeleteDeckData { id }))
        }
        49..=62 => {
            let data = InsertEntryData {
                deck_id: deck(rng)?,
                template_id: template(rng)?,
                content: entry_content(&title),
                source_id: None,
                tags: rng.chance(40).then(|| tags(rng)),
            };
            ("add entry", entries::add_entry(db, data).map(|_| ()))
        }
        63..=70 => {
            let id = entry(rng)?;
            let values = UpdateEntryValues {
                content: entry_content(&title),
                tags: rng.chance(40).then(|| tags(rng)),
            };
            (
                "update entry",
                entries::update_entry(db, UpdateEntryData { id, values }).map(|_| ()),
            )
        }
        71..=74 => {
            let ids = ids(db, "SELECT id FROM entries")
                .into_iter()
                .filter(|_| rng.chance(50))
                .collect();
            let data = UpdateEntriesTagsData {
                ids,
                add: tags(rng),
                remove: tags(rng),
            };
            ("tag entries", entries::update_entries_tags(db, data))
        }
        75..=78 => {
            let id = entry(rng)?;
            (
                "delete entry",
                entries::delete_entries(db, DeleteEntriesData { ids: vec![id] }),
            )
        }
        79..=92 => {
            let id = any(db, rng, "SELECT id FROM cards")?;
            let card = cards::get_card(db, &id).expect("card reads")?;
            let now = i64::try_from(system_ms()).expect("fits");
            let reps = card.reps + 1;
            let data = LessonResultData {
                card: UpdateCardProgress {
                    id: id.clone(),
                    state: 2,
                    due_at: now + i64::from(reps) * 86_400_000,
                    stability: f64::from(reps) * 1.5,
                    stability_fast: 1.0,
                    difficulty: 5.0,
                    scheduled_days: f64::from(reps),
                    learning_steps: 0,
                    reps,
                    lapses: 0,
                    last_reviewed_at: Some(now),
                },
                review: InsertReviewData {
                    card_id: id,
                    rating: 3,
                    state: if reps == 1 { 0 } else { 2 },
                    due_at: now,
                    last_reviewed_at: card.last_reviewed_at,
                    reviewed_at: now,
                    stability: 0.0,
                    stability_fast: 0.0,
                    difficulty: 0.0,
                    scheduled_days: 0.0,
                    learning_steps: 0,
                    time: 10,
                    is_ignored: false,
                },
            };
            ("grade", lessons::submit_lesson_result(db, data))
        }
        93..=95 => {
            let ids = ids(db, "SELECT id FROM cards")
                .into_iter()
                .filter(|_| rng.chance(40))
                .collect();
            ("reset", cards::reset_cards_progress(db, ResetCardsProgressData { ids }))
        }
        96 => {
            let due_at = i64::try_from(system_ms()).expect("fits") + 86_400_000;
            let cards = ids(db, "SELECT id FROM cards")
                .into_iter()
                .filter(|_| rng.chance(40))
                .map(|id| CardDueDate { id, due_at })
                .collect();
            (
                "set due date",
                cards::set_cards_due_date(db, SetCardsDueDateData { cards }),
            )
        }
        97 => {
            let ids = ids(db, "SELECT id FROM cards")
                .into_iter()
                .filter(|_| rng.chance(40))
                .collect();
            let is_suspended = rng.chance(60);
            (
                "suspend",
                cards::set_cards_suspended(db, SetCardsSuspendedData { ids, is_suspended }),
            )
        }
        _ => {
            let patch = if rng.chance(50) {
                json!({ "defaults": { "algorithm": algorithm(rng)?, "template": template(rng)? } })
            } else {
                json!({ "dailyLimits": { "total": 60 + rng.below(100) } })
            };
            (
                "learning settings",
                settings::patch_settings(db, SettingsName::Learning, patch).map(|_| ()),
            )
        }
    };
    Some(match result {
        Ok(()) => op.to_string(),
        Err(error) => format!("{op} refused ({})", error.code),
    })
}
