//! Pointers to a deleted algorithm or template, repaired against the real server (`crates/koloda-sync-proto/PROTOCOL.md`
//! §Referents are not parents). Its log keeps only the newest pointer, so a choice made after a delete reaches an away
//! device behind the tombstone; the `koloda` tests' space never compacts and cannot show that.

use koloda::app::init::seed_db;
use koloda::domain::algorithms::{
    DeleteAlgorithmData, InsertAlgorithmData, UpdateAlgorithmData, UpdateAlgorithmValues,
};
use koloda::domain::cards::UpdateCardProgress;
use koloda::domain::lessons::LessonResultData;
use koloda::domain::reviews::InsertReviewData;
use koloda::domain::settings::SettingsName;
use koloda::domain::templates::DeleteTemplateData;
use koloda::repo::{algorithms, lessons, settings, templates};

use crate::common::{system_ms, Device, Space};
use crate::fixtures::{algorithm_data, seed_data, Library};

/// FSRS-7 weights unlike the fixture's, as an optimizer might fit them.
const OTHER_WEIGHTS: &str = "0.1104, 2.2395, 3.9221, 11.7841, 6.1686, 0.6457, 3.6807, 1.9795, 0, 1.3826, \
                             0.7024, 0.5999, 0.8146, 0.6398, 1, 1.3207, 0.6707, 3.8668, 0.4416, 0.0934, 1.8631, \
                             0.6162, 1.0869, 0.1567, 0.0801, 0.2421, 0.9464, 0.1433, 0.7145, 0, 0.5667, 0.3734, \
                             0.5333, 0.3048";

const DAY_MS: i64 = 24 * 60 * 60 * 1000;

fn sync(device: &Device) {
    device.engine.sync_now().expect("the device syncs");
}

fn add_algorithm(device: &Device, title: &str) -> String {
    let mut data: InsertAlgorithmData = algorithm_data(title);
    data.content.weights = OTHER_WEIGHTS.to_string();
    algorithms::add_algorithm(&device.db, data)
        .expect("the algorithm is created")
        .id
}

fn delete_algorithm(device: &Device, id: &str, successor: Option<&str>) {
    algorithms::delete_algorithm(
        &device.db,
        DeleteAlgorithmData {
            id: id.to_string(),
            successor_id: successor.map(str::to_string),
        },
    )
    .expect("the algorithm is deleted");
}

/// Grades `card` Good for the `reps`th time, `at` ms from now, from the state it is in.
fn grade(device: &Device, card: &str, reps: i32, at: i64) {
    let now = i64::try_from(system_ms()).expect("now fits") + at;
    let due_at = now + i64::from(reps) * 10 * DAY_MS;
    lessons::submit_lesson_result(
        &device.db,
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
                last_reviewed_at: None,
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
    .expect("the grade is saved");
}

/// The title of the deck's algorithm, and how often its card was graded.
fn studied(device: &Device, library: &Library) -> (String, i64) {
    let algorithm = device.deck(&library.deck).expect("the deck exists").algorithm_id;
    (
        device.text(&format!("SELECT title FROM algorithms WHERE id = '{algorithm}'")),
        device.count(&format!("SELECT reps FROM cards WHERE id = '{}'", library.card)),
    )
}

/// A device X and a device Y that hold the same library, whose card is graded once. The other algorithms have other
/// weights than the deck's, so a repair replays the card's memory.
struct TwoDevices {
    space: Space,
    y: Device,
    library: Library,
    successor: String,
    chosen: String,
}

impl TwoDevices {
    fn new() -> TwoDevices {
        let space = Space::new();
        let x = &space.device;
        // WHY: a repair that knows no successor picks the lowest id. This row keeps that apart from the successor.
        add_algorithm(x, "Lowest id");
        let library = x.library();
        let successor = add_algorithm(x, "Successor");
        let chosen = add_algorithm(x, "Chosen");
        grade(x, &library.card, 1, -20 * DAY_MS);
        sync(x);
        let y = space.server.join(x);
        sync(&y);
        assert_eq!(studied(&y, &library), ("FSRS".to_string(), 1));
        TwoDevices {
            space,
            y,
            library,
            successor,
            chosen,
        }
    }

    fn x(&self) -> &Device {
        &self.space.device
    }
}

#[test]
fn an_algorithm_chosen_and_a_grade_made_after_a_delete_survive_a_device_that_was_away() {
    let two = TwoDevices::new();
    let (x, y, library) = (two.x(), &two.y, &two.library);

    delete_algorithm(x, &library.algorithm, Some(&two.successor));
    sync(x);
    x.update_deck(&library.deck, "Spanish", &two.chosen, &library.template);
    grade(x, &library.card, 2, 0);
    sync(x);
    sync(y);
    sync(x);

    let expected = ("Chosen".to_string(), 2);
    assert_eq!(
        (studied(x, library), studied(y, library)),
        (expected.clone(), expected),
        "(on X, on Y)"
    );
}

#[test]
fn a_template_chosen_after_a_delete_survives_a_device_that_was_away() {
    let space = Space::new();
    let x = &space.device;
    let algorithm = x.add_algorithm("FSRS");
    let lowest = x.add_template("Lowest id");
    let doomed = x.add_template("Doomed");
    let chosen = x.add_template("Chosen");
    let deck = x.add_deck(&algorithm, &doomed, "Spanish");
    sync(x);
    let y = space.server.join(x);
    sync(&y);

    x.update_deck(&deck, "Spanish", &algorithm, &lowest);
    templates::delete_template(&x.db, DeleteTemplateData { id: doomed }).expect("the template is deleted");
    sync(x);
    x.update_deck(&deck, "Spanish", &algorithm, &chosen);
    sync(x);
    sync(&y);
    sync(x);

    let template = |device: &Device| device.deck(&deck).expect("the deck exists").template_id;
    assert_eq!((template(x), template(&y)), (chosen.clone(), chosen), "(on X, on Y)");
}

#[test]
fn a_learning_default_chosen_after_a_delete_survives_a_device_that_was_away() {
    let space = Space::with(|device| {
        seed_db(&device.db, seed_data(100)).expect("the first run seeds");
    });
    let x = &space.device;
    let lowest = add_algorithm(x, "Lowest id");
    let chosen = add_algorithm(x, "Chosen");
    sync(x);
    let y = space.server.join(x);
    sync(&y);
    let (doomed, template) = x.learning_defaults();
    assert_eq!(y.learning_defaults().0, doomed);
    let set_default = |algorithm: &str| {
        let patch = serde_json::json!({ "defaults": { "algorithm": algorithm, "template": template } });
        settings::patch_settings(&x.db, SettingsName::Learning, patch).expect("the default is set");
    };

    set_default(&lowest);
    delete_algorithm(x, &doomed, None);
    sync(x);
    set_default(&chosen);
    sync(x);
    sync(&y);
    sync(x);

    let default = |device: &Device| device.learning_defaults().0;
    assert_eq!((default(x), default(&y)), (chosen.clone(), chosen), "(on X, on Y)");
}

#[test]
fn decks_go_to_the_named_successor_after_an_offline_edit_of_their_deleted_algorithm() {
    let two = TwoDevices::new();
    let (x, y, library) = (two.x(), &two.y, &two.library);

    algorithms::update_algorithm(
        &y.db,
        UpdateAlgorithmData {
            id: library.algorithm.clone(),
            values: UpdateAlgorithmValues {
                title: "Renamed offline".to_string(),
                content: algorithm_data("Renamed offline").content,
                notes: None,
            },
        },
    )
    .expect("the algorithm is edited");
    // WHY: X never saw this deck, so no re-point of X's own hides where Y's repair put it.
    let added = y.add_deck(&library.algorithm, &library.template, "Added offline");
    delete_algorithm(x, &library.algorithm, Some(&two.successor));
    grade(x, &library.card, 2, 0);
    sync(x);
    sync(y);
    sync(x);

    let expected = ("Successor".to_string(), 2);
    assert_eq!(
        (studied(x, library), studied(y, library)),
        (expected.clone(), expected),
        "(on X, on Y)"
    );
    let algorithm = |device: &Device| device.deck(&added).expect("the deck exists").algorithm_id;
    assert_eq!(
        (algorithm(x), algorithm(y)),
        (two.successor.clone(), two.successor.clone()),
        "the added deck (on X, on Y)"
    );
}
