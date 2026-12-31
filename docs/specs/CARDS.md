# Cards

## Scope

Covers cards: scheduling state, review history, resetting progress, preview, and card views.
It is also the home for what rendered markdown may contain, wherever the app renders it.
Content, adding, editing, and deleting are covered by ENTRIES.md, since a card's content is its entry's.
Does not cover deck management (DECKS.md), template management (TEMPLATES.md), lesson flow (LESSON-SESSION.md),
the FSRS algorithm itself (ALGORITHMS.md), or AI card generation (ASSISTANT-CARD-GENERATION.md).
Images, audio, and video in card content (inserting, formats, where they show) are covered by MEDIA.md.

## What it is

A card is a unit of study inside a deck.
It is an entry studied with one layout of the entry's template, and for a cloze layout one cloze number; see ENTRIES.md.
It shows its entry's content, and carries its own scheduling state that determines when it comes up for review.

## Core model

- **Card** — the unit of study; an entry and a layout, with scheduling state
- **Card state** — where the card sits in the spaced-repetition flow (see §Card State)
- **Card content** — its entry's content; see ENTRIES.md (§Content)
- **Scheduling data** — numbers that drive when the card comes up next, populated by the algorithm

### Relationships

- A card's entry, layout, deck, and template are fixed; see ENTRIES.md (§Relationships).
  A card does not store a template of its own: its template is its entry's.
  Table, edit, preview, and lessons resolve the template per card.
- A card's deck's algorithm defines the scheduling data.
  Cards do not store an algorithm of their own; see DECKS.md (§Relationships).
- Grading a card updates its state, scheduling data, and due time, and creates a review record.
  It does not change the entry's other cards.
- Lock and delete rules for a template in use are in TEMPLATES.md (§Locking).

## Rendered Markdown

Markdown is rendered in card preview, in lessons, and in assistant messages, including reasoning.
Rendering keeps the formatting and drops anything that could run code or reach the network on its own.

- Scripts and other active content are removed.
- Styles written into the content are removed; rendered markdown uses the app's own styles.
- Images show only when they are card images or come from the app itself.
  Where card images, audio, and video show is in MEDIA.md (§Where Media Shows).
  Images from other sites or embedded in the text are not shown; their alt text shows instead.
  Showing a card or a reply never contacts another site.
- Links stay clickable.
  In the desktop app, a web link opens in the system browser and the app window stays on the app.
  Other kinds of links do nothing in the desktop app.
  In the web app, a link follows normal browser behavior and leaves the app in the current tab.
  In the mobile app, a web link opens in the system browser, and other kinds of links do nothing.
- In the mobile app, raw HTML in card text loses its tags, and their text shows as plain text.
- A fenced code block shows its syntax in color when its fence names a language the app knows.
  The language is the first word after the opening fence, such as `ts` or `python`.
  The app knows about eighty languages, and common short names such as `bash` and `py` count as their language.
  A block in markup such as HTML also colors the scripts and styles inside it.
  A block with no language, or one the app does not know, shows plain, and the app does not guess a language.
  The colors come from the color theme, light or dark, in every app.
  In assistant reasoning, code shows in the reasoning's muted color.
- Math written in TeX shows as formulas; see §Math.
- Links to app screens show only in assistant replies; see ASSISTANT-MESSAGES.md (§Message Content).
  Elsewhere such a link shows as its text.

### Math

Delimiters mark a formula, in any rendered markdown:

```text
\( x^2 \)      a formula inside a line
\[ x^2 \]      a formula on a line of its own
$$ x^2 $$      the same
```

- A single "$" is text, so prices stay as written.
- A formula with a blank line in it starts on a line of its own.
- In a table, a "|" inside a formula is written "\|".
- Chemistry is written with `\ce{…}`, as in `\ce{2H2 + O2 -> 2H2O}`.
- A formula takes the color of the text around it.
  One on a line of its own scrolls sideways when it is wider than its place.
- A formula the app cannot read shows as it is written, and the rest of the text still renders.
- Links and images inside a formula do not work.
- Code shows its delimiters as text.
- A cloze deletion can be part of a formula; see LESSON-SESSION.md (§Field Operations).

## Card State

A card's state is one of four values, set by the algorithm based on its review history:

- **untouched** — never graded; no due time, no scheduling numbers
- **learn** — currently in its first learning phase
- **review** — graduated from learning and on the review schedule
- **relearn** — failed out of review and re-learning the card

A card's state is visible in the card views and on the card details view.
The state's visual style changes as it moves between phases.

## Scheduling Data

Each card carries the scheduling numbers the algorithm uses to compute its next due time.
A card with no state has zero values and no due time.
A card that has been graded has a due time and populated values for each scheduling field.

On the card details view, the user sees stability, difficulty, and lapses, plus the due time when one is set.
The cards table can show these and the interval as columns (§Table View).
The remaining scheduling fields are not shown in the management UI.

The user does not edit these numbers directly, except through resetting progress.
Applying optimized weights recomputes stability and difficulty; see ALGORITHMS.md (§Optimization).

## Card Details

The card details view shows the card's editable content and tags, and its state.
If the card has been graded, it also shows the due time,
the visible scheduling numbers, review history, and a reset action.
It always shows the creation time and a delete action.
The update time shows once the content has been edited.
When the card's template has more than one layout or a cloze one, it also shows the title of the card's layout,
with the cloze number of a cloze card, as "Cloze · c2".

Editing the content or the tags edits the card's entry; see ENTRIES.md (§Editing Entries).
The delete action deletes the card's entry; see ENTRIES.md (§Deleting Entries).

## Review History

Graded cards show a review history on the details view.
Each entry is a timestamp and a grade.
Entries are listed oldest first, by when each review was made,
including reviews made on another device and synced later.
Untouched cards have no review history section.

Resetting progress or deleting the card's entry removes the history.

## Resetting Progress

The user can reset a graded card's progress back to a fresh state, or the progress of a selected group of cards.
The card's content stays the same; only its scheduling is wiped.

- Every scheduling field is reset to its default value.
- Review history: see §Review History.
- The card becomes indistinguishable from a freshly added card,
  except for its creation time, its update time, and its content.

Reset is only available on cards that have been graded.
Reset asks for confirmation.

A selection's reset covers only the selected cards that have been graded.
Its confirmation says how many cards it resets.
With none of them graded, the reset is not available.
A card deleted or reset on another device before the user confirms is skipped.
After the reset, the selection is cleared.

## Card Preview

The user can preview a card from the table or from the card details view, without saving any changes.
Preview renders the card against its template the same way a lesson does — field operations,
submit, reveal, and typed-answer comparison behave as in a lesson.

Preview does not grade the card, does not save content typed in the preview, and does not create a review.

## Card Views

The user can switch between two ways to browse a deck's cards: a table view and a stack view.
The chosen view is remembered while the app stays open; it is not persisted across reloads.

On narrow screens the stack view is forced and the view toggle is hidden.

A deck with subdecks offers its own cards (the default) or also those of every deck below it.
With subdecks, the table adds a Deck column and the stack shows each card's deck title.

### Table View

The table view shows every card in a paginated, sortable table.
Each row shows the card's content, its state, and its due time (if scheduled).
The creation and update time columns start hidden; the user can show them like any other column.
A Tags column, also hidden at first, lists each card's tags (ENTRIES.md (§Tags)), separated by spaces.
Per-row actions let the user preview, edit, or delete the card.

Scheduling columns also start hidden:

- lapses
- reviews: how many times the card was graded
- difficulty
- stability
- interval: the time from the card's last grade to its due time
- time spent: the total time of the card's reviews, in minutes
- average time: the time spent per review, in seconds

The reviews and the two time columns leave out reviews marked ignored, as statistics do (STATISTICS.md (§Relationships)).
An untouched card shows a dash in every scheduling column.
A graded card whose reviews are all ignored shows 0 reviews and 0 time spent, and a dash for its average.
Sorting by a scheduling column puts the cards that show a dash last, in either direction.

Each content cell shows its value on one line.
A value that does not fit is cut short with an ellipsis, so every row has the same height.
The full content is in the card's preview and on its details view.

- A text field shows as written.
- A markdown field shows the text the rendered card would show, without formatting.
  Marks for emphasis, headings, lists, tables, and code are left out, and a link shows its text without its address.
  A formula shows its TeX without the delimiters.
- A card image, audio, or video file shows as MEDIA.md (§Where Media Shows) says.
  Any other image shows its alt text.

Sorting uses the text the cells show, and search the text the content columns show.
Formatting marks, link addresses, and card images are not searched, nor are deck titles, layout titles, or tags: opening
the subdeck, the layout filter, and the tag filter find those.

When one of the shown cards' templates has more than one layout or a cloze one, the table adds a Layout column that
names each card's layout as §Card Details does.
Otherwise there is no Layout column.

When cards in the deck use more than one template, content columns are aligned by field position.
If titles at a position agree, that title is the column header; otherwise the header is a positional label.
Each cell resolves the value through that card's own template.

The table supports:

- selecting individual cards, or all cards on the current page at once
- bulk delete and bulk reset on the selected cards (ENTRIES.md (§Deleting Entries), §Resetting Progress)
  - Selection survives search and filters.
    The selection count, bulk delete, bulk reset, and tag changes cover only the selected cards that match them.
- adding tags to, and removing tags from, the selected cards' entries, each entry once (ENTRIES.md (§Tags))
  - Each opens a tags input as in ENTRIES.md (§Adding Entries); removing suggests only the tags the selection carries.
  - Removing a tag removes its children too.
  - The selection stays after a tag change.
- filtering by state, by due status (overdue or not yet due), and by template when more than one template is in use
  - An untouched card has no due time and matches "not yet due", not "overdue"
- filtering by layout, when the table shows the Layout column
  - The choices are the layouts of the shown cards' templates.
    With cards of more than one template, each choice names its template too.
- filtering by tag, when a shown card has tags
  - The choices are the shown cards' tags as a tree by "::", with a parent that only its children name.
  - A card matches when it carries any chosen tag, or a child of one.
- full-text search across the card content
- showing, hiding, and reordering columns
- pagination with a chosen page size

### Stack View

The stack view shows one card at a time using the card details view, so it names the card's layout as §Card Details
says.
The user moves between cards with previous and next buttons.
A counter shows the current position and the total number of cards.
There is no filtering, selection, or pagination in the stack view.

## Mobile App

The mobile app browses and changes the cards of the decks it already has.

- A deck on the Decks tab opens that deck's own cards, as DECKS.md (§Mobile App) says.
- Each card in the list shows its first two fields on one line each, as §Table View shows a field.
  A card's image, audio, or video file shows as a symbol of its kind.
- Each card also shows its state, and its due time once it has been graded.
  A card whose template has more than one layout or a cloze one also names its layout.
- A deck with no cards says so.
  Pulling the list down refreshes it.
- A search finds cards by the text their fields show, as §Table View says, ignoring case.
- The filters and the sort are on a screen of their own, opened from the deck's cards.
  The button that opens it counts the filters and the sort that are on.
- The filters filter by state, by due status, by template, and by layout, as §Table View says.
  Within each, a card matches any chosen value; with none chosen, every card matches.
- The sort orders the list by one field position, the state, the due time, the creation time, or the update time,
  ascending or descending.
  Field positions are named as §Table View names its content columns, and a field sorts by the text the list shows.
  A card with no due time or no update time sorts as the earliest.
  Cards that tie keep their order, and with no sort chosen the list is in the order the cards were added.
- Reset clears the filters and the sort.
- The list applies the search and the filters together, sorted, and says so when no card matches.
  The search, the filters, and the sort last while the deck stays open.
- Tapping a card opens its card view.
  It shows each field with its title, a markdown field rendered as in a lesson, unlike the editor on desktop.
- The card view shows the state, the creation time, and the update time once the content has been edited.
  A graded card also shows its due time, the scheduling numbers §Scheduling Data names, and its review history.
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
- A failed delete or reset shows its error on the card view.
- A long press on a card in the list starts selecting it.
  While selecting, a tap selects or clears a card instead of opening it, and back ends the selection.
- The selection's count and its delete follow §Table View: they cover only the selected cards that match the search
  and the filters.
  With none of them selected, the delete is not available.
  The delete asks first, and a failed one shows its error.
- The selection's reset follows §Resetting Progress, among the selected cards that match the search and the filters.
  A failed one shows its error.
- It has no table view, stack view, or column choices.
