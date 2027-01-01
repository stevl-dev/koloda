# Lesson Session

## Scope

Covers a lesson once it is open: its phases, the init screen and default amounts, studying, field operations,
submitting, grading, learn-ahead, session progress, result persistence, completion, and early termination.
Does not cover the lessons overview, today's progress, starting a lesson, or lesson hotkeys; those are LESSONS.md.
Does not define daily limits or the learning-day window; those are LEARNING-SETTINGS.md.

## What it is

A lesson session is one study run, from opening a lesson to closing it.
The user picks how many cards of each type to study, then works through them one by one.
For each card the user reveals or types answers, then grades the card.
Each grade updates the card's scheduling and records a review.

Closing the lesson clears the session.

## Core model

- **Card type** — New, Learn, Review, or Total; see LESSONS.md (§Core model)
- **Amounts** — how many cards of each type the user chose for this lesson
- **Progress** — how many cards are done versus still pending in this session
- **Pending results** — graded results waiting to be saved, one at a time
- **Phase** — closed, preparing, configuring, loading cards, studying, or finished

### Relationships

- Amounts are chosen at init, then used to load lesson data.
- Each card in the session uses its own template; see CARDS.md (§Relationships).
  It uses its deck's algorithm.
- Grading a card queues its result to be saved and advances to the next card.

## Phases

A lesson moves through six phases: closed, preparing, configuring, loading cards, studying, and finished.

- **closed** — no lesson is open.
- **preparing** — the lesson has opened and the app is loading the available counts and today's review totals.
- **configuring** — the init screen is shown with the loaded counts.
  The user edits the amounts for the lesson.
- **loading cards** — the user pressed Start and the cards for the chosen amounts are being loaded.
- **studying** — the cards are shown and graded one by one.
- **finished** — every card in the session has been graded,
  or the session ended with nothing to study; the completion screen is shown.

What closing a lesson does depends on the phase:

- In **preparing** and **configuring**, it closes immediately, and the lesson does not start.
- In **loading cards** and **studying**, it asks for confirmation before closing; see §Early Termination.
- In **finished**, it closes immediately.

## Init

Before studying begins, the user sees an init screen.
It shows, for each card type:

- the amount that will be studied
- how many cards of that type are available
- today's learned count and daily limit; see LESSONS.md (§Today's Progress)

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

If the user opened the lesson from the count of a specific type (not "Total"), only that type gets a non-zero default.
The other types start at zero.
The user can still raise any type before starting.

If the user opened from the "Total" count, defaults fill "New", then "Learn", then "Review".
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

1. "New" cards, oldest first, at most one per entry (LESSONS.md §New Cards of an Entry)
2. "Learn" cards that are due, soonest due first
3. "Review" cards that are due, soonest due first

Each card is shown using its own layout; see TEMPLATES.md (§Layout) and ENTRIES.md (§Cards of an Entry).
The layout is an ordered list of fields.
Each field has an operation that controls how it appears during study.

While a card is active, the lesson shows its progress (§Progress).
It also shows either the "Continue" button or the grade buttons,
depending on whether the card has been submitted yet.

### Field Operations

- **display** — the field value is visible immediately
- **reveal** — the field is hidden until the card is submitted, then it appears
- **type** — the user types an answer before submit
- **cloze** — the field shows from the start, with the card's cloze deletions hidden until submit

Text fields support every operation.

A cloze field shows each deletion with the card's cloze number as "[...]", or as its hint in brackets
(ENTRIES.md (§Cloze Deletions)).
Submitting shows the deletions' text in their place.
Both are highlighted.
Every other deletion shows its text, so a card whose number the text no longer has hides nothing.
A deletion in a markdown field can hold formatting, list items, or the content of a table cell.
One around a whole code block, table, or table row, or around a link's address, is not supported:
the block loses its shape, or the link breaks.
A deletion can also be part of a formula; see MATH.md (§Cloze Deletions in a Formula).
In a type field, the user types the answer.
The first text type field in the layout is focused automatically.
Submitting from a type field is in §Submitting a Card.

After submit, a typed text answer is compared to the real value.
What counts as a difference, and how the diff setting marks it, is LEARNING-SETTINGS.md (§Typed Answers).

If they match, the typed answer is shown as correct.
If they do not match, the typed answer is shown as incorrect and the correct value is shown below it.
Unless the diff is off, the typed answer then marks where it differs:

- a wrong part is underlined
- an extra part is struck through
- a missing part is inserted at its place, on a tinted background

Each mark reads apart without color.

An empty typed answer, or an empty correct value, shows a muted "empty" label in its place.

Markdown fields are rendered as formatted content; see RENDERED-MARKDOWN.md (§Allowed Content).
They participate in reveal visibility through the layout, but they do not present a typing input.
A markdown field set to type behaves like reveal: it is hidden until the card is submitted.

A layout item whose field is empty on the card, or holds only whitespace, is not shown, before or after submit.
This lets a template use optional fields without leaving gaps (ENTRIES.md (§Content)).
A text field set to type is the exception: it is always shown.
Typing nothing is then the right answer: a blank answer matches, and no correct value is shown below it.

If every shown field is display-only, there is nothing to submit.
The card is treated as already submitted and grade buttons appear immediately.
A card with no shown field is blank, with the grade buttons.

### Submitting a Card

While the card is not yet submitted, the lesson shows "Continue".
Pressing "Continue" submits the card.

Submit reveals hidden fields, swaps type inputs for the answer comparison, and shows the grade buttons.

Submit does nothing if the card is already submitted.

## Grading

After a card is submitted, the lesson shows four grades: "Again", "Hard", "Good", and "Easy".
Each button shows how soon the card would be due if that grade is chosen.
That time counts from the moment the grade is chosen, however long the card was on screen.

Choosing a grade:

1. Records how long the card was on screen, capped at one hour
2. Builds the updated card schedule and a review entry from the chosen grade
3. Queues that result to be saved
4. Advances to the next card, or finishes the lesson if none remain

### Learn Ahead

After a grade, the updated card may be appended back onto the end of the current lesson.
That happens when learn-ahead is configured and the card's new due time falls before the cutoff from now.

The appended card is studied later in the same session, after the cards already in the session.
Learn-ahead can make the session longer than the amounts chosen at init.
If learn-ahead is unset, the card has no due time, or the due is at or after the cutoff, it is not appended.

## Progress

While studying, the lesson shows how many cards are done and how many are still pending.
Both counts cover every card currently in the session, including cards appended by learn-ahead.

## Persisting Results

Graded results are saved one at a time.
A result that fails to save shows as failed while the lesson is open.
A failed save is not retried automatically.
If learn-ahead appended that card again and it is not on screen yet, the lesson drops it.

A result is saved only if the card was not graded or reset since the lesson loaded it, on this device or another.
Otherwise the card keeps its newer progress, and the save shows as failed.
A due date set by hand meanwhile does not stop the save: the grade replaces it.
See CARDS.md (§Setting a Due Date).

Closing the lesson keeps every result.
Results already saved stay saved, and those still waiting go on being saved after it closes, in the same order.
A save that fails after the lesson closed is not shown.

## Completion

When every card in the session has been graded, the lesson is finished.
The lesson says that it is done.

If card data fails to load after the user starts the lesson, the lesson is also finished.
It then shows the load error instead.
The lesson also finishes with the load error when the counts, totals, or learning settings fail to load at open.

A button closes the finished lesson.

## Early Termination

Closing while cards are loading or being studied asks for confirmation; see §Phases.

The confirmation offers "Continue studying" or "End session".
"Continue studying" dismisses the confirmation and leaves the current card as it was.
"End session" ends the lesson immediately.

Ending a lesson mid-study keeps the grades given so far; see §Persisting Results.

## Desktop and Web

The lesson runs in a dialog, with its progress in the header and its buttons in the footer.

- While preparing, the dialog shows its title and no content yet.
- A type field is a text area, so an answer can have several lines.
- Escape, the "Close popover" hotkey, and the dialog close control all close or interrupt the lesson, as §Phases says.
- Back while cards are loading or being studied asks for the same confirmation, and the page stays.
  Leaving the page in any other way closes the lesson.
- When a card in the lesson's decks has tags, the init screen also offers a tag choice, set to every card at first.
  It lists the tags of the cards in those decks as a tree by "::".
  Choosing a tag counts the available cards again for it, and sets the amounts again as §Default Amounts says;
  "Start" waits for those counts.
- A finished lesson says "Done", and its button is "Close".
- A first lesson can add a line under the grades, and can say at the end when the first of its cards comes back;
  see ONBOARDING.md (§Grade Hints).

### Keyboard and Focus

Enter or Space submits the card, unless focus is in a text input or textarea, where those single-key shortcuts are
ignored.
From a type field, Enter without modifiers still submits the card.
Space in a type field inserts a space.

If there is no type field to focus, "Continue" is focused when the card appears.
"Good" is focused by default among the grades, and "Close" on a finished lesson.
Grade hotkeys are in LESSONS.md (§Hotkeys).

### Progress Summaries and Dots

While studying, the header shows two summaries:

- done counts on one side — "New", "Learn", "Review", and their sum
- pending counts on the other — "Total" first, then the per-type breakdown

These counts follow each card's scheduling state when it appears in the session list.

Progress dots represent every card currently in the session.
The current card is highlighted.
Each finished card's dot reflects save status:

- success when the result was saved
- error when saving failed
- pending when not yet saved or not yet graded

## Mobile App

The lesson is a screen of its own.

- A type field holds one line, and the keyboard's return key submits the card.
  So when spaces inside the answer count (LEARNING-SETTINGS.md §Typed Answers), a value with a line break is never
  matched.
- A tap on a card with no type field submits it, as "Continue" does.
  On a card with a type field, a tap beside the field only closes the keyboard.
- A bar shows the share of cards done, beside the two counts (§Progress).
  There are no counts per type and no progress dots.
- When a result fails to save, the lesson shows how many have failed, while studying and once it is finished.
- The back button, the back gesture, and the screen's back control close the lesson, as §Phases says.
- The confirmation (§Early Termination) is only its two choices, with no title or message.
- A finished lesson says "Lesson done", and its button is "Back to lessons".
- The init screen offers no tag choice.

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
A sideways drag that starts on a formula wider than its place scrolls the formula and never grades
(MATH.md §How a Formula Shows).
