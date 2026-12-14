# Lessons

## Scope

Covers the lessons overview and today's progress on the Dashboard, starting a lesson, amount selection, studying,
grading, learn-ahead, session progress, result persistence, completion, early termination, and lesson hotkeys.
Does not cover deck or template editing, FSRS algorithm internals, or hotkey binding configuration.
Does not define daily limits, the learning-day window, or how today's review totals are counted.
Those are LEARNING-SETTINGS.md.

## What it is

A lesson is a study session.
The user picks how many cards of each type to study, then works through them one by one.
For each card the user reveals or types answers, then grades the card.
Each grade updates the card's scheduling and records a review.

A lesson can target one deck or all decks at once.
It runs in a dialog.
Closing the dialog clears the session.

## Core model

- **Card type** — how a card is counted for study:
  - **New** — cards that have never been reviewed
  - **Learn** — cards currently in learning or relearning that are due
  - **Review** — cards in review that are due
  - **Total** — the sum of the three types above
- **Available counts** — cards of each type ready to study now, per deck and across all decks
- **Amounts** — how many cards of each type the user chose for this lesson
- **Daily limits** — caps for the current learning day; defined in LEARNING-SETTINGS.md (§Daily Limits)
- **Today's review totals** — how many of each type have been studied in the current learning day;
  defined in LEARNING-SETTINGS.md (§Learning Day)
- **Progress** — how many cards of each type are done versus still pending in this session
- **Pending results** — graded results waiting to be saved, one at a time
- **Phase** — closed, preparing, configuring, loading cards, studying, or finished

### Relationships

- Available counts come from the user's decks and due times.
- Amounts are chosen at init, then used to load lesson data.
- Today's review totals and daily limits appear on the Dashboard and at init; see §Today's Progress.
- Each card in the session uses its own template; see CARDS.md (§Relationships).
  It uses its deck's algorithm.
- Grading a card queues its result to be saved and advances to the next card.

## Lessons Overview

The Dashboard lists every deck with available counts for "New", "Learn", "Review", and "Total".
A first row aggregates the same counts across all decks.

A deck's counts include its subdecks' cards (DECKS.md §Core model); the all-decks row counts each card once.
The decks show as the deck list's tree and share its collapsed decks (DECKS.md §Listing and Navigation).
Sorting by a column lists the decks flat until the sort is cleared.

Each count is a badge.
A badge with a non-zero count starts a lesson of that type for that deck (or for all decks on the aggregate row).
A badge with zero is disabled and shows "0".

The counts refresh every minute while the Dashboard is open, so a card shows soon after it comes due.

When every count is zero, the Dashboard says when the next card comes due, such as "Next card in 14 hours".
That is the soonest learn or review card not yet due, in any deck.
New cards do not count, since they are never due.
With no such card, the Dashboard shows only the zeros.

## Today's Progress

The Dashboard shows how many cards of each type have already been studied today, against that type's daily limit.
New, Learn, Review, and Total are each shown.
The same figures are shown at lesson init; see §Init.

What counts as today and how Total is summed are LEARNING-SETTINGS.md (§Learning Day).
What unlimited and a limit of zero mean is LEARNING-SETTINGS.md (§Daily Limits).

Closing a lesson refreshes these figures.

## Starting a Lesson

Clicking an enabled badge opens the lesson dialog.
The click carries a lesson type and an optional deck.

The lesson takes cards from that deck and every deck below it, or from all decks when no deck is set.

Navigation hotkeys are off while the dialog is open.
Closing the lesson restores them and refreshes the available counts and today's review totals.

How Escape and the "Close popover" hotkey close the dialog is in §Phases.

Only one lesson dialog can be active.
If a lesson is already open, a second start request is ignored.

## Hotkeys

A lesson uses configurable hotkeys and fixed system keys.
Binding configuration, conflict resolution, and validation are HOTKEYS.md.
That system does not see system keys and does not warn about them.

Configurable hotkeys:

- The "Close popover" hotkey closes or interrupts the lesson; see §Phases.
- The "Submit" hotkey submits the init form and the current study card while a text field is focused.
- The "Again", "Hard", "Good", and "Easy" hotkeys grade the submitted card.
  They fire on key release while studying.

System keys are not configurable and are not checked for conflicts:

- `Escape` closes or interrupts the lesson; see §Phases.
- `Enter` or `Space` submit the current card; see §Submitting a Card.

A focused audio or video player on a card does not take these keys: Space submits rather than starting playback.

Overlapping a configurable hotkey with a system key is HOTKEYS.md.

## Phases

A lesson moves through six phases: closed, preparing, configuring, loading cards, studying, and finished.

- **closed** — no lesson is open.
- **preparing** — the dialog has opened and the app is loading the available counts and today's review totals.
  The dialog shows its title and no content yet.
- **configuring** — the init screen is shown with the loaded counts.
  The user edits the amounts for the lesson.
- **loading cards** — the user pressed Start and the cards for the chosen amounts are being loaded.
- **studying** — the cards are shown and graded one by one.
- **finished** — every card in the session has been graded,
  or the session ended with nothing to study; the completion screen is shown.

Escape, the "Close popover" hotkey, and the dialog close control all close or interrupt the lesson.
The effect depends on the phase.

- In **preparing** and **configuring**, the dialog closes immediately.
  The lesson does not start.
- In **loading cards** and **studying**, the dialog asks for confirmation before closing.
- In **finished**, the dialog closes immediately.

## Init

Before studying begins, the user sees an init screen.
It shows, for each card type:

- the amount that will be studied
- how many cards of that type are available
- today's learned count and daily limit; see §Today's Progress

"New", "Learn", and "Review" amounts are editable number fields.
Each field is capped at the available count for that type.
The "Total" amount is the sum of the three and is not edited directly.

The "Start" button is disabled while the "Total" amount is zero.
Closing from init is in §Phases.

### Default Amounts

Defaults are computed once available counts and today's review totals are loaded.
They respect both per-type daily limits and the total daily limit.

For each type, the default is the minimum of:

- cards available of that type
- remaining room under that type's daily limit
- remaining room under the total daily limit, when that type counts toward "Total"

If the user opened the lesson from a specific type badge (not "Total"), only that type gets a non-zero default.
The other types start at zero.
The user can still raise any type before starting.

If the user opened from the "Total" badge, defaults fill "New", then "Learn", then "Review".
Each type that counts toward "Total" consumes remaining "Total" allowance as it goes.
Types that do not count toward "Total" leave that allowance untouched.

See LEARNING-SETTINGS.md (§Daily Limits) for unlimited and for a limit of zero.

Editing an amount after defaults are set recalculates "Total".
Manual edits are not re-clamped to daily limits — only to the available count for that type.

## Studying

When the user starts the lesson, cards are loaded for the chosen amounts and filters.
If the load succeeds but matches no cards — for example because cards were removed after init —
the lesson skips studying and shows the completion screen immediately.

Cards are included in this order:

1. "New" cards, oldest first
2. "Learn" cards that are due, soonest due first
3. "Review" cards that are due, soonest due first

Each card is shown using its own template's layout; see CARDS.md (§Relationships).
The layout is an ordered list of fields.
Each field has an operation that controls how it appears during study.

While a card is active, the header shows progress amounts and progress dots.
The footer shows either the "Continue" button or the grade buttons,
depending on whether the card has been submitted yet.

### Field Operations

- **display** — the field value is visible immediately
- **reveal** — the field is hidden until the card is submitted, then it appears
- **type** — the user types an answer before submit

Text fields support all three operations.
For a type field, the user edits in a text area.
The first text type field in the layout is focused automatically.
Submitting from a type field is in §Submitting a Card.

After submit, a typed text answer is compared to the real value.
Leading and trailing whitespace never counts.
Learning settings decide whether letter case, accents, punctuation, and inner spaces count
(LEARNING-SETTINGS.md (§Typed Answers)).

If they match, the typed answer is shown as correct.
If they do not match, the typed answer is shown as incorrect and the correct value is shown below it.
The typed answer then marks where it differs, by character or by word:

- a wrong part is underlined
- an extra part is struck through
- a missing part is inserted at its place, on a tinted background

Each mark reads apart without color.
A difference that does not count is not marked.
With the diff turned off, the whole answer is shown as incorrect, without marks.

An empty typed answer, or an empty correct value, shows a muted "empty" label in its place.

Markdown fields are rendered as formatted content; see CARDS.md (§Rendered Markdown).
They participate in reveal visibility through the layout, but they do not present a typing input.
A markdown field set to type behaves like reveal: it is hidden until the card is submitted.

A layout item whose field is empty on the card, or holds only whitespace, is not shown, before or after submit.
This lets a template use optional fields without leaving gaps (CARDS.md (§Card Content)).
A text field set to type is the exception: it is always shown.
Typing nothing is then the right answer: a blank answer matches, and no correct value is shown below it.

If every shown field is display-only, there is nothing to submit.
The card is treated as already submitted and grade buttons appear immediately.
A card with no shown field is blank, with the grade buttons.

### Submitting a Card

While the card is not yet submitted, the footer shows "Continue".
Pressing "Continue" submits the card.
Enter or Space also submit, unless focus is in a text input or textarea — then those single-key shortcuts are ignored.
From a type field, Enter without modifiers still submits the card.
Space in a type field inserts a space.

Submit reveals hidden fields, swaps type inputs for the answer comparison, and shows the grade buttons.

Submit does nothing if the card is already submitted.

If there is no type field to focus, "Continue" is focused when the card appears.

## Grading

After a card is submitted, the footer shows four grades: "Again", "Hard", "Good", and "Easy".
Each button shows how soon the card would be due if that grade is chosen.
"Good" is focused by default.

Choosing a grade:

1. Records how long the card was on screen, capped at one hour
2. Builds the updated card schedule and a review entry from the chosen grade
3. Queues that result to be saved
4. Advances to the next card, or finishes the lesson if none remain

Grade hotkeys are in §Hotkeys.
A first lesson can add a line under the grades; see ONBOARDING.md (§Grade Hints).

### Learn Ahead

After a grade, the updated card may be appended back onto the end of the current lesson.
That happens when learn-ahead is configured and the card's new due time falls before the cutoff from now.

The appended card is studied later in the same session, after the cards already in the session.
Learn-ahead can make the session longer than the amounts chosen at init.
If learn-ahead is unset, the card has no due time, or the due is at or after the cutoff, it is not appended.

## Progress

While studying, the header shows two summaries:

- done counts on one side — "New", "Learn", "Review", and their sum
- pending counts on the other — "Total" first, then the per-type breakdown

Progress dots represent every card currently in the session, including cards appended by learn-ahead.
The current card is highlighted.
Progress counts follow each card's scheduling state when it appears in the session list.

Each finished card's dot reflects save status:

- success when the result was saved
- error when saving failed
- pending when not yet saved or not yet graded

## Persisting Results

Graded results are saved one at a time; each save shows on its progress dot (§Progress).
A failed save is not retried automatically.

Results already saved stay saved even if the user later abandons the lesson.

Closing the lesson discards results that were graded but not yet saved.
It does not roll back results that were already saved.

## Completion

When every card in the session has been graded, the lesson is finished.
The content area shows "Done".

If card data fails to load after the user starts the lesson, the lesson is also finished.
The content area shows the load error instead of "Done".
The lesson also finishes with the load error when the counts, totals, or learning settings fail to load at open.

A first lesson can add when its cards come back; see ONBOARDING.md (§Grade Hints).

The footer shows "Close", focused by default.
Closing is in §Phases.

## Early Termination

Closing while cards are loading or being studied asks for confirmation; see §Phases.

The confirmation offers "Continue studying" or "End session".
"Continue studying" dismisses the confirmation and leaves the current card as it was.
"End session" ends the lesson immediately.

Ending a lesson mid-study does not undo grades that were already saved.
What happens to results not yet saved is in §Persisting Results.

## Mobile App

The mobile app runs lessons with fewer choices than the desktop and web apps.

- Its Lessons tab lists the same rows as the Dashboard (§Lessons Overview), with the all-decks row first.
  Its rows are flat, by title.
  Each count starts a lesson of its type, as a badge does; a count of zero starts nothing.
  A row with nothing due says so instead of showing its counts.
  The tab shows no rows, not even the all-decks row, while the library has no decks.
  Pulling the list down refreshes the counts.
  It does not say when the next card comes due.
  A deck's title opens nothing there; its cards open from the Decks tab, as DECKS.md (§Mobile App) says.
- Above the list, the Lessons tab shows today's progress (§Today's Progress).
  Pulling the list down refreshes it too.
- In a type field, the keyboard's return key submits the card.
- While studying, the lesson shows how many cards are done and how many are left, with a bar of the share done.
  It shows these instead of the per-type amounts and the progress dots (§Progress).
  When a result fails to save, it shows how many have failed.
- There are no lesson hotkeys.
- The back button, the back gesture, and the screen's back control close the lesson, as the dialog close control
  does (§Phases).
- The confirmation (§Early Termination) is only its two choices, with no title or message.

A revealed card is graded with the buttons or with a swipe:

- left is "Again"
- down is "Hard"
- right is "Good"
- up is "Easy"

Each grade button shows its swipe direction, and while the user drags the card it shows the grade the swipe would
give.
A swipe shorter than the app's distance springs back and grades nothing.
A card too long for the screen scrolls instead: a vertical drag scrolls it while it can still scroll that way, and
swipes only at its top or bottom edge.
