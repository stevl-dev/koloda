use koloda::app::error::error_codes;
use koloda::domain::settings::SettingsName;
use koloda::domain::statistics::GetStatisticsData;
use koloda::repo::{reviews, settings, statistics};

use crate::common::fixtures::{add_algorithm, add_card, add_deck, add_template, insert_review_row};
use crate::common::{learning_settings_with_day_start, test_db};

fn now() -> i64 {
    koloda::app::utility::get_current_timestamp().expect("timestamp should be available")
}

#[test]
fn today_in_statistics_matches_todays_review_totals() {
    let db = test_db();
    let algorithm_id = add_algorithm(&db, "FSRS");
    let template_id = add_template(&db, "Basic");
    let deck_id = add_deck(&db, &algorithm_id, &template_id, "Deck");
    let card_id = add_card(&db, &deck_id, &template_id, "question");
    settings::set_settings(
        &db,
        SettingsName::Learning,
        learning_settings_with_day_start(100, 100, 100, 100, "04:00"),
    )
    .expect("learning settings should be set");

    let now = now();
    insert_review_row(&db, &card_id, 0, 0, now);
    insert_review_row(&db, &card_id, 1, 0, now);
    insert_review_row(&db, &card_id, 3, 0, now);
    insert_review_row(&db, &card_id, 2, 0, now);
    insert_review_row(&db, &card_id, 2, 1, now);
    insert_review_row(&db, &card_id, 2, 0, now - 2 * 86_400_000);

    let totals = reviews::get_todays_review_totals(&db).expect("today totals should succeed");
    let stats = statistics::get_statistics(&db, GetStatisticsData::default()).expect("statistics should succeed");

    let today = stats.days.last().expect("today has reviews");
    assert_eq!(stats.days.len(), 2);
    assert_eq!(today.date, stats.today);
    assert_eq!(today.new, totals.review_totals.untouched);
    assert_eq!(today.learning + today.relearning, totals.review_totals.learn);
    assert_eq!(today.review, totals.review_totals.review);
}

#[test]
fn statistics_fail_with_db_get_without_learning_settings() {
    let db = test_db();

    let error = statistics::get_statistics(&db, GetStatisticsData::default()).expect_err("no learning settings");

    assert_eq!(error.code, error_codes::DB_GET);
}
