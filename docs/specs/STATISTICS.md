# Statistics

## Scope

Covers the Statistics page: its filters, how reviews are counted into learning days, and its sections:
activity, retention, hours, forecast, collection, distributions, time, and cards added.
Does not cover today's progress on the Dashboard; that is LESSONS.md (§Today's Progress).
Does not define the learning day itself; that is LEARNING-SETTINGS.md (§Learning Day).
Does not cover what happens to a card's reviews when it is reset or deleted; that is CARDS.md (§Review History).

## What it is

Statistics show how the user's studying went over time.
They are read from the reviews the user has made and from the cards' scheduling.
Nothing on the page changes data.

The page lives in the main navigation, right after the Dashboard.
It shows the figures for all decks or for one deck, over a chosen period.

## Core model

- **Review** — one grade given to a card in a lesson, with the card's state before the grade and the time spent
- **Learning day** — the day a review counts toward; see LEARNING-SETTINGS.md (§Learning Day)
- **Deck filter** — all decks, or one deck with or without its subdecks
- **Period** — how far back the period-bound figures reach: a month, 3 months, a year, or all time
- **Streak** — consecutive learning days with at least one review
- **True retention** — the share of reviews of cards in review state that were not graded Again
- **Desired retention** — the retention the deck's preset aims for; see ALGORITHMS.md
- **Young and mature** — a card in review is mature once it is scheduled 21 days or more apart, young before that
- **Stability** — how many days the card's memory lasts, as the deck's preset models it; see ALGORITHMS.md
- **Difficulty** — how hard the card is to remember, from 1 to 10, as the preset models it
- **Retrievability** — the chance the user recalls the card now, from its memory and the time since its last review

### Relationships

- A review counts toward the learning day it was saved in, the same way today's review totals count it.
  So the statistics' figures for today match today's progress on the Dashboard.
- Reviews marked ignored are left out, as they are from today's review totals.
- Reviews synced from another device count like the device's own.
- The statistics show the reviews that exist.
  Resetting or deleting a card removes its reviews, and with them its share of the statistics.
- The assistant reads the period's figures summed, not the charts by day or hour.
  See ASSISTANT-DATA-ACCESS.md (§Resources).

## Filters

The deck filter lists All decks, then the decks as the deck list's tree, each subdeck indented under its parent.
All decks is the default.
Choosing a deck limits every figure to that deck's cards and their reviews.

For a deck with subdecks, a second choice sets the scope:

- With subdecks — the deck's cards and those of every deck below it (DECKS.md §Core model); the default
- This deck — the deck's own cards only

The period is one of:

- Month — the last 30 learning days, today included
- 3 months — the last 90 learning days
- Year — the last 365 learning days
- All time — from the first learning day with a review

Month is the default.
The filters are not saved; leaving the page and coming back starts from the defaults.

While another deck's figures load, the page keeps showing the previous figures.

## Activity

The activity section shows:

- Reviews per learning day over the period, as bars split by the card's state before the grade:
  new, learning, relearning, and review.
  For a year the bars sum weeks, starting on Monday; for all time they sum calendar months.
- A calendar of the last year of learning days, shaded by how many reviews each had.
  The calendar does not follow the period.
- The current streak and the longest streak, in days, over all time.

The current streak ends today.
While today has no reviews yet, it ends yesterday instead, so an unfinished day does not break it.
A day without reviews before that ends it.

Pointing at a bar or a calendar day shows its date and its counts.

When the filtered reviews are empty, the section says so instead of showing charts.

## Retention

The retention section counts the reviews in the period:

- True retention, as a percentage.
  With no reviews of cards in review state in the period, it shows a dash.
- The preset's desired retention, next to it, when every deck in scope uses the same preset.
  With All decks, or a subtree whose decks use different presets, it is not shown.
- How many reviews of cards in review state there were.
- How many reviews got each grade, Again, Hard, Good, and Easy, with each one's share of them.
- The same grade counts split by the card's state before the grade: new, learning, relearning, and review.
  Each state shows each grade's share of that state's reviews; a state without reviews shows only zeros.

## Hours

The hours section shows, for each hour of the day, the reviews made in that hour over the period.
It also shows the true retention of each hour's reviews of cards in review state.
An hour with no such reviews has no retention bar.

The hour is the local time of the review on the device that shows the statistics.
A review counts toward the learning day it was saved in, as the activity counts it, so the period's hours match its
days.
When the clock goes back for daylight saving, the repeated hour counts as one hour.

When the period has no reviews, the section says so instead of showing charts.

## Forecast

The forecast shows how many cards come due on each learning day ahead, today included.
Its span is one of:

- Month — the next 30 learning days
- 3 months — the next 90 learning days
- Year — the next 365 learning days

Month is the default.
The span is not saved, and it is chosen apart from the period.
For a year the bars sum weeks, starting on Monday, as the activity bars do.

Cards that are already overdue count toward today.
New cards are left out, since they are not due until they are studied.
Suspended cards are left out, the overdue ones too, since no lesson shows them.
The section also shows the cards due today, the overdue cards, and the cards due over the span.
A card is overdue when it came due before today's learning day started.
The forecast does not follow the period.

When no card comes due over the span, the section says so instead of showing a chart.

## Collection

The collection section counts the cards by their state now: new, learning, relearning, and review.
It splits the cards in review into young and mature.
Suspended cards are a figure of their own, left out of the others; see CARDS.md (§Suspending Cards).
It does not follow the period.

## Distributions

The distributions section shows how the cards in review state spread over four measures:

- Interval — the days between the card's last review and the next.
- Stability, in days.
- Difficulty, as a percentage: 1 reads as 0% and 10 as 100%.
- Retrievability, as a percentage.

Each has a bar per range of values and the average over the cards.
Intervals and stability use ranges that widen with the days, from under a day to two years and more.
Difficulty and retrievability use ten ranges of ten percent each.

Retrievability is each card's own at the moment the figures are read.
It uses the preset of the card's deck, also when All decks is chosen, so cards of decks with different presets
show side by side.
A card in review with no recorded last review has no retrievability.

The section does not follow the period: it describes the cards now.
When the deck has no cards in review, the section says so instead of showing charts.

## Time

The time section shows the time spent on reviews in the period:

- The total, in minutes.
- The average per review, in seconds; a dash when the period has no reviews.
- Minutes per learning day, summed into weeks or months as the activity bars are.

The time of one review has a cap, so a card left open counts at most that; see LESSON-SESSION.md (§Grading).

## Cards Added

The cards added section shows how many cards were added on each learning day of the period, and their total.
The bars sum weeks or months as the activity bars do.
A card counts toward the learning day it was added in, whatever its state now.
A deleted card no longer counts; resetting a card's progress does not change when it was added.

For all time the section starts at the first learning day with a review or a card added, whichever came first.
When no card was added in the period, the section says so instead of showing a chart.

## Mobile App

The mobile app has no Statistics page yet.
Its assistant still reads the statistics, as on the desktop.
