# Cards

## Scope

Covers cards: scheduling state, review history, setting a due date, resetting progress, suspending,
preview, and card views.
Content, adding, editing, and deleting are covered by ENTRIES.md, since a card's content is its entry's.
The table view is covered by CARDS-TABLE.md.
Does not cover deck management (DECKS.md), template management (TEMPLATES.md), lesson flow (LESSON-SESSION.md),
the FSRS algorithm itself (ALGORITHMS.md), or AI card generation (ASSISTANT-CARD-GENERATION.md).
What rendered markdown may contain is in RENDERED-MARKDOWN.md.
Images, audio, and video in card content (inserting, formats, where they show) are covered by MEDIA.md.

## What it is

A card is a unit of study inside a deck.
It is an entry studied with one layout of the entry's template, and for a cloze layout one cloze number; see ENTRIES.md.
It shows its entry's content, and carries its own scheduling state that determines when it comes up for review.

## Core model

- **Card** — the unit of study; an entry and a layout, with scheduling state
- **Card state** — where the card sits in the spaced-repetition flow (see §Card State)
- **Card content** — its entry's content; see ENTRIES.md (§Content)
- **Layout name** — the title of the card's layout, with the cloze number of a cloze card, as "Cloze · c2"
- **Suspended card** — a card the user keeps out of lessons; see §Suspending Cards
- **Scheduling data** — numbers that drive when the card comes up next, populated by the algorithm

### Relationships

- A card's entry, layout, deck, and template are fixed; see ENTRIES.md (§Relationships).
  A card does not store a template of its own: its template is its entry's.
  Every place that shows a card, lessons included, resolves the template per card.
- A card's deck's algorithm defines the scheduling data.
  Cards do not store an algorithm of their own; see DECKS.md (§Relationships).
- Grading a card updates its state, scheduling data, and due time, and creates a review record.
  It does not change the entry's other cards.
- Lock and delete rules for a template in use are in TEMPLATES.md (§Locking).

## Card State

A card's state is one of four values, set by the algorithm based on its review history:

- **untouched** — never graded; no due time, no scheduling numbers
- **learn** — currently in its first learning phase
- **review** — graduated from learning and on the review schedule
- **relearn** — failed out of review and re-learning the card

A card's state is visible where the deck's cards are browsed and on the card details view.
A suspended card shows a "Suspended" mark beside its state; see §Suspending Cards.

## Scheduling Data

Each card carries the scheduling numbers the algorithm uses to compute its next due time.
A card with no state has zero values and no due time.
A card that has been graded has a due time and populated values for each scheduling field.

On the card details view, the user sees stability, difficulty, and lapses, plus the due time when one is set.
The view shows no other scheduling field.

The user does not edit these numbers directly, except through setting a due date and resetting progress.
Applying optimized weights recomputes stability and difficulty; see ALGORITHMS.md (§Optimization).

## Card Details

The card details view shows the card's content and its state.
If the card has been graded, it also shows the due time,
the visible scheduling numbers, review history, an action to set the due date, and a reset action.
It always shows the creation time, an action to suspend or unsuspend the card, and a delete action.
The update time shows once the content has been edited.

Editing the content edits the card's entry; see ENTRIES.md (§Editing Entries).
The delete action deletes the card's entry; see ENTRIES.md (§Deleting Entries).

## Review History

Graded cards show a review history on the details view.
Each entry is a timestamp and a grade.
A due date set by hand is an entry too: the timestamp of the change, and the date that was set.
Entries are listed oldest first, by when each review was made,
including reviews made on another device and synced later.
Untouched cards have no review history section.

Resetting progress or deleting the card's entry removes the history.

## Setting a Due Date

The user can set the due date of a graded card, or of a selected group of cards, by hand.

- The user types a number of days from today, or a range of them, such as 3-10.
  Each number is a whole number from 0 to 36,500, and a range starts with the smaller one.
  Anything else cannot be applied.
- With a range, each card gets a day of its own, drawn at random from the range, both ends included.
- The card comes due when that learning day starts; see LEARNING-SETTINGS.md (§Learning Day).
  0 is today's learning day, so the card is due at once.
- The preset's maximum interval does not limit the date.
- A card in the learn or relearn state moves to the review state and leaves its remaining steps.
- The card's interval becomes the time from its last review to the new due time, and zero if that is negative.
  A date far ahead can so make the card count as mature; see STATISTICS.md (§Core model).
- Stability, difficulty, lapses, and the number of reviews stay.
  The next grade schedules the card as usual, by the time that passed since its last review.
- The review history shows the change; see §Review History.
  It is not a review: daily totals, statistics, and optimization leave it out.
- A later reschedule moves the date like any other; see ALGORITHMS.md (§Rescheduling).

An untouched card has no due date to set, so the action is only available on graded cards.
A selection's change covers only the selected cards that have been graded, and says how many they are.
With none of them graded, it is not available.
A card deleted or reset on another device before the user applies the date is skipped.
After the change, the selection is cleared.

## Resetting Progress

The user can reset a graded card's progress back to a fresh state, or the progress of a selected group of cards.
The card's content stays the same; only its scheduling is wiped.

- Every scheduling field is reset to its default value.
- Review history: see §Review History.
- The card becomes indistinguishable from a freshly added card,
  except for its creation time, its update time, and its content.
- A suspended card stays suspended.

Reset is only available on cards that have been graded.
Reset asks for confirmation.

A selection's reset covers only the selected cards that have been graded.
Its confirmation says how many cards it resets.
With none of them graded, the reset is not available.
A card deleted or reset on another device before the user confirms is skipped.
After the reset, the selection is cleared.

## Suspending Cards

The user can suspend a card, or a selected group of cards, to keep it out of lessons without losing anything.
Any card can be suspended, an untouched one too.

- A suspended card is in no lesson and in no lesson count; see LESSONS.md.
- It keeps its content, state, schedule, and review history.
  Unsuspending brings it back with the due time it has, so a card whose due time passed meanwhile is due at once.
- Only the chosen card is suspended, not the entry's other cards.
- The user can still edit, preview, reset, and delete it, and set its due date.
  None of these unsuspends it.
- Optimization, applied weights, and rescheduling treat it like any other card; see ALGORITHMS.md.
  So a reschedule can move its due time.
- A lesson that was already open when the card was suspended still shows it.
  The grade is saved, and the card stays suspended.
- A grade made on another device does not unsuspend it.
- Statistics count it apart; see STATISTICS.md (§Collection).

One action covers a selection: it suspends while any selected card is not suspended, and unsuspends when all are.
Neither direction asks for confirmation, and the selection stays.
A card deleted on another device meanwhile is skipped.

## Card Preview

The user can preview a card from the card details view, without saving any changes.
Preview renders the card against its template the same way a lesson does — field operations,
submit, reveal, and typed-answer comparison behave as in a lesson.

Preview does not grade the card, does not save content typed in the preview, and does not create a review.

## Desktop and Web

- The state's visual style changes as the card moves between phases.
- The card details view edits the content in place, and the entry's tags too (ENTRIES.md §Tags).
- When the card's template has more than one layout or a cloze one, the card details view also shows the layout name.
- The cards table can show the visible scheduling numbers, the due time, and the interval as columns (CARDS-TABLE.md).
  The remaining scheduling fields are not shown in the management UI.
- The table offers the preview too.

### Card Views

The user can switch between two ways to browse a deck's cards: a table view and a stack view.
The chosen view is remembered while the app stays open; it is not persisted across reloads.

On narrow screens the stack view is forced and the view toggle is hidden.

A deck with subdecks offers its own cards (the default) or also those of every deck below it.
With subdecks, the table adds a Deck column and the stack shows each card's deck title.

### Stack View

The stack view shows one card at a time using the card details view, so it shows the layout name too.
The user moves between cards with previous and next buttons.
A counter shows the current position and the total number of cards.
There is no filtering, selection, or pagination in the stack view.

## Mobile App

The card details view is the card view, a screen that the deck's cards open.

- The state is plain text that looks the same in every phase.
- A deck on the Decks tab opens that deck's own cards, as DECKS.md (§Mobile App) says.
- Each card in the list shows its first two fields on one line each, as CARDS-TABLE.md (§Cells) shows a field.
  A card's image, audio, or video file shows as a symbol of its kind.
- Each card also shows its state, a "Suspended" mark when it is suspended, and its due time once it has been graded.
  A card whose template has more than one layout or a cloze one also shows its layout name.
- A deck with no cards says so.
  Pulling the list down refreshes it.
  On Android, a list that could not load offers Try again.
- A search finds cards by the text their fields show, as CARDS-TABLE.md (§Sorting and Search) says,
  ignoring case.
- The filters and the sort are on a screen of their own, opened from the deck's cards.
  The button that opens it counts the filters and the sort that are on.
- The filters filter by state, by due status, by suspended or not, by template, and by layout, as
  CARDS-TABLE.md (§Filters) says.
  Within each, a card matches any chosen value; with none chosen, every card matches.
- The sort orders the list by one field position, the state, the due time, the creation time, or the update time,
  ascending or descending.
  Field positions are named as CARDS-TABLE.md (§Columns) names its content columns, and a field sorts by the text the
  list shows.
  A card with no due time or no update time sorts as the earliest.
  Cards that tie keep their order, and with no sort chosen the list is in the order the cards were added.
- Reset clears the filters and the sort.
- The list applies the search and the filters together, sorted, and says so when no card matches.
  The search, the filters, and the sort last while the deck stays open.
- Tapping a card opens its card view.
  It shows each field with its title, a markdown field rendered as in a lesson, and nothing is edited in place.
- The card view shows the state, the creation time, and the update time once the content has been edited.
  A graded card also shows its due time, the scheduling numbers §Scheduling Data names, and its review history.
  It does not show the layout name, which the list does.
- A card deleted on another device while its view is open says it no longer exists.
- Preview on the card view previews the card as §Card Preview says, and back returns to the card view.
  The list offers no preview.
- Edit on the card view opens a form with a text field for each field of the card's template.
  It saves as ENTRIES.md (§Editing Entries) says, and then returns to the card view.
  The phone shows no tags (ENTRIES.md §Tags); a save keeps the entry's tags as they are.
  A rejected field shows its error under that field; going back discards the draft without asking.
- A change synced from another device shows in a form the user has not touched yet.
- "Add a card" on a deck's cards opens a form for the deck's current template, as ENTRIES.md (§Adding Entries) says.
  After each add, the form clears, stays open, and says how many cards it has added.
  Going back discards the draft without asking.
  When the system closes the app in the background, the form for that deck shows the draft again.
  If the deck uses another template by then, the form starts empty.
  The text of a field that the template no longer has does not come back.
  The phone keeps one such draft, the last one.
- A deck whose template is missing offers no add, and says why.
- The card view deletes the card's entry as ENTRIES.md (§Deleting Entries) says, asking first, and then returns to
  the deck's cards.
- On a graded card, the card view resets progress as §Resetting Progress says, asking first.
- On a graded card, the card view sets the due date as §Setting a Due Date says.
- The card view suspends and unsuspends the card as §Suspending Cards says.
- A failed delete, reset, due date, or suspend shows its error on the card view.
- A long press on a card in the list starts selecting it.
  While selecting, a tap selects or clears a card instead of opening it, and back ends the selection.
- The selection's count and its delete follow CARDS-TABLE.md (§Selection): they cover only the selected cards that
  match the search and the filters.
  With none of them selected, the delete is not available.
  The delete asks first, and a failed one shows its error.
- The selection's reset follows §Resetting Progress, among the selected cards that match the search and the filters.
  A failed one shows its error.
- The selection's due date follows §Setting a Due Date, among the same cards as the reset.
  A failed one shows its error.
- The selection's suspend follows §Suspending Cards, among the selected cards that match the search and the filters.
  With none of them selected, it is not available.
  A failed one shows its error.
- The phone has no table view, stack view, or column choices.
