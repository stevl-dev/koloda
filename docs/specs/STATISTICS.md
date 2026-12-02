# Statistics

## Scope

Covers the Statistics page: its filters, how reviews are counted into learning days, and the activity it shows.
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
- **Deck filter** — all decks, or one deck
- **Period** — how far back the period-bound figures reach: a month, 3 months, a year, or all time
- **Activity** — reviews per learning day, the last year of reviews as a calendar, and streaks
- **Streak** — consecutive learning days with at least one review

### Relationships

- A review counts toward the learning day it was saved in, the same way today's review totals count it.
  So the statistics' figures for today match today's progress on the Dashboard.
- Reviews marked ignored are left out, as they are from today's review totals.
- Reviews synced from another device count like the device's own.
- The statistics show the reviews that exist.
  Resetting or deleting a card removes its reviews, and with them its share of the statistics.

## Filters

The deck filter lists All decks, then each deck.
All decks is the default.
Choosing a deck limits every figure to that deck's cards and their reviews.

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

## Mobile App

The mobile app has no Statistics page yet.
