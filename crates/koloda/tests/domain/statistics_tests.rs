use chrono::{DateTime, TimeZone};
use chrono_tz::{America::New_York, Tz};
use koloda::domain::statistics::{
    count_overdue, forecast_by_learning_day, group_added_by_learning_day, group_reviews_by_hour,
    group_reviews_by_learning_day, StatisticsAddedDay, StatisticsForecastDay, StatisticsHour, StatisticsReview,
    FORECAST_DAYS,
};

const HOUR_MS: i64 = 60 * 60 * 1000;
const DAY_MS: i64 = 24 * HOUR_MS;

fn ny(year: i32, month: u32, day: u32, hour: u32, minute: u32) -> DateTime<Tz> {
    New_York
        .with_ymd_and_hms(year, month, day, hour, minute, 0)
        .single()
        .expect("test datetime should be valid in America/New_York")
}

fn review(at: DateTime<Tz>, state: i32, rating: i32) -> StatisticsReview {
    StatisticsReview {
        created_at: at.timestamp_millis(),
        state,
        rating,
        time: 1000,
    }
}

fn dates(reviews: &[StatisticsReview], day_starts_at: &str) -> Vec<String> {
    group_reviews_by_learning_day(reviews, &New_York, day_starts_at)
        .expect("grouping should succeed")
        .into_iter()
        .map(|day| day.date)
        .collect()
}

#[test]
fn a_review_before_the_boundary_belongs_to_the_previous_learning_day() {
    let reviews = [review(ny(2024, 1, 2, 4, 29), 2, 3), review(ny(2024, 1, 2, 4, 30), 2, 3)];

    assert_eq!(dates(&reviews, "04:30"), ["2024-01-01", "2024-01-02"]);
}

#[test]
fn reviews_in_one_learning_day_share_one_entry_across_midnight() {
    let reviews = [review(ny(2024, 1, 1, 23, 0), 2, 3), review(ny(2024, 1, 2, 1, 0), 2, 3)];

    assert_eq!(dates(&reviews, "04:00"), ["2024-01-01"]);
}

#[test]
fn a_learning_day_spans_the_daylight_saving_change() {
    // America/New_York springs forward on 2024-03-10 at 02:00, so that learning day lasts 23 hours.
    let reviews = [
        review(ny(2024, 3, 10, 4, 0), 2, 3),
        review(ny(2024, 3, 11, 3, 59), 2, 3),
        review(ny(2024, 3, 11, 4, 0), 2, 3),
    ];

    assert_eq!(dates(&reviews, "04:00"), ["2024-03-10", "2024-03-11"]);
}

#[test]
fn a_learning_day_that_starts_in_the_spring_gap_ends_at_the_configured_time() {
    let reviews = [
        review(ny(2024, 3, 10, 12, 0), 2, 3),
        review(ny(2024, 3, 11, 2, 45), 2, 3),
    ];

    assert_eq!(dates(&reviews, "02:30"), ["2024-03-10", "2024-03-11"]);
}

#[test]
fn a_day_counts_states_ratings_review_lapses_and_time() {
    let at = ny(2024, 1, 2, 12, 0);
    let reviews = [
        review(at, 0, 3),
        review(at, 1, 1),
        review(at, 3, 2),
        review(at, 2, 1),
        review(at, 2, 4),
    ];

    let days = group_reviews_by_learning_day(&reviews, &New_York, "00:00").expect("grouping should succeed");

    assert_eq!(days.len(), 1);
    let day = &days[0];
    assert_eq!(
        (day.new, day.learning, day.relearning, day.review),
        (1, 1, 1, 2),
        "states count by the state recorded on the review"
    );
    assert_eq!((day.again, day.hard, day.good, day.easy), (2, 1, 1, 1));
    assert_eq!(day.review_again, 1, "only an Again on a review-state card is a lapse");
    assert_eq!(
        (day.new_good, day.learning_again, day.relearning_hard, day.review_easy),
        (1, 1, 1, 1),
        "each grade counts under the state recorded on its review"
    );
    assert_eq!(
        (day.new_again, day.learning_good, day.relearning_again, day.review_good),
        (0, 0, 0, 0)
    );
    assert_eq!(day.time, 5000);
}

fn hour(date: &str, hour: i64, reviews: i64, review: i64, review_again: i64) -> StatisticsHour {
    StatisticsHour {
        date: date.into(),
        hour,
        reviews,
        review,
        review_again,
    }
}

#[test]
fn hours_keep_the_local_hour_and_the_learning_day_it_falls_in() {
    let reviews = [
        review(ny(2024, 1, 2, 22, 10), 2, 1),
        review(ny(2024, 1, 2, 22, 50), 0, 3),
        review(ny(2024, 1, 3, 3, 59), 2, 3),
        review(ny(2024, 1, 3, 4, 0), 2, 3),
    ];

    let hours = group_reviews_by_hour(&reviews, &New_York, "04:00").expect("grouping should succeed");

    assert_eq!(
        hours,
        [
            hour("2024-01-02", 22, 2, 1, 1),
            hour("2024-01-02", 3, 1, 1, 0),
            hour("2024-01-03", 4, 1, 1, 0),
        ]
    );
}

#[test]
fn a_repeated_hour_at_the_daylight_saving_change_counts_as_one() {
    let first_pass = New_York
        .with_ymd_and_hms(2024, 11, 3, 1, 30, 0)
        .earliest()
        .expect("1:30 happens on the change day");
    let second_pass = first_pass + chrono::Duration::hours(1);
    let reviews = [review(first_pass, 2, 3), review(second_pass, 2, 1)];

    let hours = group_reviews_by_hour(&reviews, &New_York, "04:00").expect("grouping should succeed");

    assert_eq!(hours, [hour("2024-11-02", 1, 2, 2, 1)]);
}

#[test]
fn cards_added_count_toward_the_learning_day_they_were_created_in() {
    let created_ats = [
        ny(2024, 1, 2, 12, 0).timestamp_millis(),
        ny(2024, 1, 3, 3, 59).timestamp_millis(),
        ny(2024, 1, 3, 4, 0).timestamp_millis(),
    ];

    let added = group_added_by_learning_day(&created_ats, &New_York, "04:00").expect("grouping should succeed");

    assert_eq!(
        added,
        [
            StatisticsAddedDay {
                date: "2024-01-02".into(),
                count: 2
            },
            StatisticsAddedDay {
                date: "2024-01-03".into(),
                count: 1
            },
        ]
    );
}

#[test]
fn no_reviews_give_no_days() {
    assert!(dates(&[], "04:00").is_empty());
}

#[test]
fn forecast_counts_overdue_cards_toward_today() {
    let now = ny(2024, 1, 2, 12, 0);
    let due_ats = [
        now.timestamp_millis() - 10 * DAY_MS,
        now.timestamp_millis() + HOUR_MS,
        ny(2024, 1, 3, 3, 59).timestamp_millis(),
        ny(2024, 1, 3, 4, 0).timestamp_millis(),
    ];

    let forecast = forecast_by_learning_day(&due_ats, now, "04:00").expect("forecast should succeed");

    assert_eq!(
        forecast,
        [
            StatisticsForecastDay {
                date: "2024-01-02".into(),
                count: 3
            },
            StatisticsForecastDay {
                date: "2024-01-03".into(),
                count: 1
            },
        ]
    );
}

#[test]
fn forecast_leaves_out_cards_due_after_its_last_day() {
    let now = ny(2024, 1, 2, 12, 0);
    let last_day_end = ny(2024, 1, 2, 4, 0).timestamp_millis() + FORECAST_DAYS as i64 * DAY_MS;
    let due_ats = [last_day_end - 1, last_day_end];

    let forecast = forecast_by_learning_day(&due_ats, now, "04:00").expect("forecast should succeed");

    assert_eq!(forecast.len(), 1);
    assert_eq!(forecast[0].date, "2024-12-31");
    assert_eq!(forecast[0].count, 1);
}

#[test]
fn forecast_puts_a_card_months_ahead_on_its_learning_day_across_daylight_saving() {
    let now = ny(2024, 1, 2, 12, 0);
    let due_ats = [
        ny(2024, 7, 19, 3, 59).timestamp_millis(),
        ny(2024, 7, 19, 4, 0).timestamp_millis(),
    ];

    let forecast = forecast_by_learning_day(&due_ats, now, "04:00").expect("forecast should succeed");

    assert_eq!(
        forecast,
        [
            StatisticsForecastDay {
                date: "2024-07-18".into(),
                count: 1
            },
            StatisticsForecastDay {
                date: "2024-07-19".into(),
                count: 1
            },
        ]
    );
}

#[test]
fn forecast_ends_a_learning_day_that_starts_in_the_spring_gap_at_the_configured_time() {
    let due_ats = [ny(2024, 3, 11, 2, 45).timestamp_millis()];

    let forecast =
        forecast_by_learning_day(&due_ats, ny(2024, 3, 10, 12, 0), "02:30").expect("forecast should succeed");

    assert_eq!(
        forecast,
        [StatisticsForecastDay {
            date: "2024-03-11".into(),
            count: 1
        }]
    );
}

#[test]
fn overdue_counts_cards_due_before_todays_learning_day_started() {
    let now = ny(2024, 1, 2, 12, 0);
    let today_starts = ny(2024, 1, 2, 4, 0).timestamp_millis();
    let due_ats = [
        today_starts - 10 * DAY_MS,
        today_starts - 1,
        today_starts,
        now.timestamp_millis() - HOUR_MS,
    ];

    assert_eq!(count_overdue(&due_ats, &now, "04:00").expect("count should succeed"), 2);
}
