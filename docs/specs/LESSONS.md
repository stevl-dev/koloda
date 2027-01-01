# Lessons

## Scope

Covers the lessons overview and today's progress on the Dashboard, starting a lesson, and lesson hotkeys.
Does not cover a lesson once it is open: amounts, studying, grading, learn-ahead, progress, results, and completion.
Those are LESSON-SESSION.md.
Does not cover deck or template editing, FSRS algorithm internals, or hotkey binding configuration.
Does not define daily limits, the learning-day window, or how today's review totals are counted.
Those are LEARNING-SETTINGS.md.

## What it is

A lesson is a study session.
The user picks how many cards of each type to study, then works through them one by one.
For each card the user reveals or types answers, then grades the card.
Each grade updates the card's scheduling and records a review.

A lesson can target one deck or all decks at once.
Closing the dialog clears the session.

## Core model

- **Card type** — how a card is counted for study:
  - **New** — cards that have never been reviewed
  - **Learn** — cards currently in learning or relearning that are due
  - **Review** — cards in review that are due
  - **Total** — the sum of the three types above
- **Available counts** — cards of each type ready to study now, per deck and across all decks
- **Daily limits** — caps for the current learning day; defined in LEARNING-SETTINGS.md (§Daily Limits)
- **Today's review totals** — how many of each type have been studied in the current learning day;
  defined in LEARNING-SETTINGS.md (§Learning Day)
- **Lesson session** — one lesson from open to close; see LESSON-SESSION.md

### Relationships

- Available counts come from the user's decks and due times.
- A suspended card is in no lesson, no count, and no next-card time; see CARDS.md (§Suspending Cards).
- An entry offers at most one new card at a time; see §New Cards of an Entry.
- Today's review totals and daily limits appear on the Dashboard and at init; see §Today's Progress.
- A badge starts a lesson session for its deck and type; see §Lessons Overview.

## New Cards of an Entry

An entry's cards show the same content in different layouts or cloze deletions (ENTRIES.md §Cards of an Entry).
Studying two of them on the same day would let the first give away the second, so a lesson keeps them apart:

- A lesson takes at most one new card of an entry: the first the entry made that is not suspended.
- It takes no new card of an entry whose cards were reviewed since the current learning day started
  (LEARNING-SETTINGS.md §Learning Day).
  The entry's next new card is offered from the next learning day.
  Setting a due date by hand is not a review and holds nothing back; see CARDS.md (§Setting a Due Date).

The available "New" counts count the same cards, so they match what a lesson takes.
Learn and review cards are not held back; each is taken when it is due.

## Lessons Overview

The Dashboard lists every deck with available counts for "New", "Learn", "Review", and "Total".
A first row aggregates the same counts across all decks.

A deck's counts include its subdecks' cards (DECKS.md §Core model); the all-decks row counts each card once.
The "New" count counts only the new cards a lesson would take (§New Cards of an Entry).

A badge with a non-zero count starts a lesson of that type for that deck (or for all decks on the aggregate row).

The counts refresh every minute while the Dashboard is open, so a card shows soon after it comes due.

## Today's Progress

The Dashboard shows how many cards of each type have already been studied today, against that type's daily limit.
New, Learn, Review, and Total are each shown.
The same figures are shown at lesson init; see LESSON-SESSION.md (§Init).

What counts as today and how Total is summed are LEARNING-SETTINGS.md (§Learning Day).
What unlimited and a limit of zero mean is LEARNING-SETTINGS.md (§Daily Limits).

These figures refresh with the counts, every minute while the Dashboard is open, so they start over with the
learning day.
Closing a lesson refreshes them too.

## Starting a Lesson

Clicking an enabled badge opens the lesson dialog.
The click carries a lesson type and an optional deck.

The lesson takes cards from that deck and every deck below it, or from all decks when no deck is set.

Closing the lesson restores them and refreshes the available counts and today's review totals.

Only one lesson dialog can be active.
If a lesson is already open, a second start request is ignored.

## Desktop and Web

It runs in a dialog.
Navigation hotkeys are off while the dialog is open.
How Escape and the "Close popover" hotkey close the dialog is in LESSON-SESSION.md (§Phases).

The decks show as the deck list's tree and share its collapsed decks (DECKS.md §Listing and Navigation).
Sorting by a column lists the decks flat until the sort is cleared.

Each count is a badge.
A badge with zero is disabled and shows "0".

When every count is zero, the Dashboard says when the next card comes due, such as "Next card in 14 hours".
That is the soonest learn or review card not yet due and not suspended, in any deck.
New cards do not count, since they are never due.
With no such card, the Dashboard shows only the zeros.

### Narrowing to a Tag

Before studying, the user can narrow the lesson to a tag (ENTRIES.md (§Tags)); see LESSON-SESSION.md (§Init).
A lesson on a tag takes only the cards whose entry carries the tag or one of its children, from the same decks.
The new cards of an entry (§New Cards of an Entry) and the daily limits apply as without a tag.

### Hotkeys

A lesson uses configurable hotkeys and fixed system keys.
Binding configuration, conflict resolution, and validation are HOTKEYS.md.
That system does not see system keys and does not warn about them.

Configurable hotkeys:

- The "Close popover" hotkey closes or interrupts the lesson; see LESSON-SESSION.md (§Phases).
- The "Submit" hotkey submits the init form and the current study card while a text field is focused.
- The "Again", "Hard", "Good", and "Easy" hotkeys grade the submitted card.
  They fire on key release while studying.

System keys are not configurable and are not checked for conflicts:

- `Escape` closes or interrupts the lesson; see LESSON-SESSION.md (§Phases).
- `Enter` or `Space` submit the current card; see LESSON-SESSION.md (§Submitting a Card).

A focused audio or video player on a card does not take these keys: Space submits rather than starting playback.

Overlapping a configurable hotkey with a system key is HOTKEYS.md.

## Mobile App

The mobile app lists and starts lessons with fewer choices than the desktop and web apps.
How it runs a lesson is LESSON-SESSION.md (§Mobile App).

- Its Lessons tab lists the same rows as the Dashboard (§Lessons Overview), with the all-decks row first.
  Its rows are flat, by title.
  Each count starts a lesson of its type, as a badge does; a count of zero starts nothing.
  A row with nothing due says so instead of showing its counts.
  The tab shows no rows, not even the all-decks row, while the library has no decks.
  Its counts refresh every minute, as the Dashboard's do, and when the user returns to the app.
  Pulling the list down refreshes them too.
  It does not say when the next card comes due.
  A deck's title opens nothing there; its cards open from the Decks tab, as DECKS.md (§Mobile App) says.
- Above the list, the Lessons tab shows today's progress (§Today's Progress).
  It refreshes with the counts, and when the list is pulled down.
- There are no lesson hotkeys.
- A lesson cannot be narrowed to a tag.
