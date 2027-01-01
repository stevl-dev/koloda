# Cards Table

## Scope

Covers the table view of a deck's cards: its columns, cells, sorting, search, selection, and filters.
Does not cover switching between the table and the stack view, or what the actions on a card do; that is CARDS.md.

## What it is

The cards table lists a deck's cards as rows, to find, compare, and change many of them at once.
The mobile app has no table; what its list shares with the table is in CARDS.md.

## Core model

- **Content column** — a column for one field position of the shown cards' templates
- **Scheduling column** — a column for one number of a card's schedule or reviews
- **Selection** — the cards the user has checked for a bulk action

### Relationships

- The table shows the same cards as the stack view; see CARDS.md.
- A filter or a search hides selected cards without deselecting them; see §Selection.

## Columns

The table view shows every card in a paginated, sortable table.
Each row shows the card's content, its state, with a mark when it is suspended, and its due time (if scheduled).
The creation and update time columns start hidden; the user can show them like any other column.
A Tags column, also hidden at first, lists each card's tags (ENTRIES.md (§Tags)), separated by spaces.
Per-row actions let the user preview, edit, or delete the card.
The user can show, hide, and reorder columns, and choose the page size.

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

When one of the shown cards' templates has more than one layout or a cloze one, the table adds a Layout column that
names each card's layout, with the cloze number of a cloze card, as "Cloze · c2".
Otherwise there is no Layout column.

When cards in the deck use more than one template, content columns are aligned by field position.
If titles at a position agree, that title is the column header; otherwise the header is a positional label.
Each cell resolves the value through that card's own template.

## Cells

Each content cell shows its value on one line.
A value that does not fit is cut short with an ellipsis, so every row has the same height.
The full content is in the card's preview and on its details view.

- A text field shows as written.
- A markdown field shows the text the rendered card would show, without formatting.
  Marks for emphasis, headings, lists, tables, and code are left out, and a link shows its text without its address.
  A formula shows its TeX without the delimiters.
- A card image, audio, or video file shows as MEDIA.md (§Where Media Shows) says.
  Any other image shows its alt text.

## Sorting and Search

Sorting uses the text the cells show, and search the text the content columns show.
Formatting marks, link addresses, and card images are not searched, nor are deck titles, layout titles, or tags: opening
the subdeck, the layout filter, and the tag filter find those.

The search is a full-text search across the card content.

## Selection

The user can select individual cards, or all cards on the current page at once.
Selection survives search and filters.
The selection count and every bulk action cover only the selected cards that match them.

The bulk actions are:

- delete; see ENTRIES.md (§Deleting Entries)
- reset; see CARDS.md (§Resetting Progress)
- set the due date; see CARDS.md (§Setting a Due Date)
- suspend or unsuspend; see CARDS.md (§Suspending Cards)
- add tags to, and remove tags from, the selected cards' entries, each entry once; see ENTRIES.md (§Tags)
  - Each opens a tags input as in ENTRIES.md (§Adding Entries); removing suggests only the tags the selection carries.
  - Removing a tag removes its children too.
  - The selection stays after a tag change.

## Filters

The table filters by:

- state
- due status: overdue or not yet due
  - An untouched card has no due time and matches "not yet due", not "overdue".
  - It reads the due time alone, so a suspended card can match "overdue".
- suspended or not suspended
- template, when more than one template is in use
- layout, when the table shows the Layout column
  - The choices are the layouts of the shown cards' templates.
    With cards of more than one template, each choice names its template too.
- tag, when a shown card has tags
  - The choices are the shown cards' tags as a tree by "::", with a parent that only its children name.
  - A card matches when it carries any chosen tag, or a child of one.

Within each, a card matches any chosen value; with none chosen, every card matches.
