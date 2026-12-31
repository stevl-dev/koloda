# Entries

## Scope

Covers entries: their content, their tags, which cards an entry has, adding, batch add, editing, and deleting.
Does not cover a card's scheduling, review history, progress reset, preview, or card views (CARDS.md),
template fields and layouts (TEMPLATES.md), or images and other media in content (MEDIA.md).
Accepting the assistant's generated cards is covered as a batch add; how they are generated is in
ASSISTANT-CARD-GENERATION.md.

## What it is

An entry is what the user writes: one value for each field of a template, in a deck.
Each layout of the template that shows something of the entry makes a card of it, and a cloze layout makes one for
each cloze number (§Cloze Deletions).
So one entry can be studied in more than one way, each way a card with its own progress.

The user works with cards; adding a card adds an entry, and editing a card edits its entry.

## Core model

- **Entry** — the content the user writes, in a deck, shaped by a template
- **Entry content** — values for each field of the entry's template, stored as text
- **Tag** — a name on an entry that groups it with others; see §Tags
- **Card of an entry** — the entry studied with one layout of its template, and for a cloze layout one cloze number;
  see CARDS.md

### Relationships

- An entry belongs to exactly one deck and cannot be moved to another.
- An entry stores its own template, and keeps it.
  Changing the deck's current template does not rewrite existing entries.
- Each card belongs to exactly one entry and one layout of the entry's template, and keeps both.
  A card of a cloze layout keeps its cloze number too.
- A card's deck is its entry's deck.
- An entry has at least one card when it is added.
- Lock and delete rules for a template in use are in TEMPLATES.md (§Locking).

## Content

An entry's content is a set of text values, one per field on its template.

Required fields must have a non-empty value.
Optional fields accept an empty value.
Every field of the template must be present in the content.
Content for fields that are not on the entry's template is not stored.

The stored content of one entry is at most 500,000 bytes, and links at most 200 different files.
Text outside the Latin alphabet takes two to four bytes a character.
Adding or editing an entry past either limit is refused with a message that names it.

In the management UI, every field is edited as plain text, including markdown fields.
Rendered markdown appears only in preview and lessons; see CARDS.md (§Rendered Markdown).

## Cards of an Entry

A layout shows something of an entry when it displays a field whose value is not blank.
A value of only spaces counts as blank.

A cloze layout (TEMPLATES.md §Layout) makes its cards from the cloze numbers in its cloze field instead, one for
each number, whatever its other items show.

- Adding an entry creates one card for each layout that shows something of it, and each card of a cloze layout.
- Content that would make no card is rejected.
- Devices that each create the same card before they sync end with one card, which keeps both devices' reviews.
- Each card is studied with its own layout; see TEMPLATES.md (§Layout).
- Each card has its own state, scheduling, and review history.
- Lessons take an entry's new cards one learning day at a time; see LESSONS.md (§New Cards of an Entry).

## Cloze Deletions

A cloze deletion marks a part of a text to be hidden, in Anki's syntax:

```text
{{c1::Paris}}                           hides "Paris" on card 1
{{c1::Paris::city}}                     shows the hint "city" in its place
{{c1,2::Paris}}                         hides it on cards 1 and 2
{{c1::Paris is in {{c2::France}}}}      one deletion inside another
```

Numbers run from 1 to 500.
The first `}}` closes a deletion, so one that ends in a brace, as in a formula, needs a space before it:
`{{c1::\frac{a}{b} }}`.
An opening with no closing `}}`, and a number outside the range, make no card and show as written.

## Tags

An entry carries tags, names the user gives it to group entries across decks and templates.
Every card of the entry shares them.
Tags follow Anki's rules:

- A tag has no whitespace: typing a space ends a tag and starts the next.
- A tag drops the "::" it starts or ends with; a tag left empty is dropped.
- Tags match ignoring case, so an entry carries a tag once, in the first spelling it was given.
- A tag new to the entry that matches a tag already in the library takes the library's spelling,
  the one its oldest entry carries.
- "::" nests: "japanese::grammar" is a child of "japanese", and a filter or a lesson on "japanese" takes its children.

The library's tags are every tag some entry carries, listed by name, ignoring case.
A tag no entry carries any more leaves the library.
A tag cannot yet be renamed or deleted across entries.

## Adding Entries

The user adds a card to a deck through a dialog that shows a text area for each field of the deck's current template.
Saving adds an entry with that content, and its cards.
The user cannot pick a different template when adding manually.
Two entries with identical content are still two distinct entries.

- Each required field must be filled before the entry can be saved.
- Empty optional fields are allowed.
- Content that would make no card is rejected, and the dialog says why.
- Without a template, nothing can be added.
- A tags input adds the entry's tags (§Tags).
  Typed text becomes tags on a space, Enter, or leaving the input.
  The input suggests the library's tags that start with the typed text, and each tag shows with a remove button.
- After a successful add, the form is cleared and stays open so the user can add another card.
  The tags stay, so the next card gets them too, as in Anki.
- Closing the dialog discards the draft, tags included.

### Batch Add

Entries can also be added in a batch, typically from generated content.
A batch may contain entries that use different templates.

Each entry in the batch is validated against its own template.
A single invalid entry does not abort the batch — other entries are still saved.
The result reports per-entry success or error.

If an entry's template no longer exists, that entry fails to add.
Other entries in the batch with valid templates still succeed.

## Editing Entries

The card details view edits the content and the tags of the card's entry.
Every card of the entry shows the change.
The tags input works as in §Adding Entries, and a change to the tags alone can be saved.

Editing only changes the content and the tags.
The entry's deck and template, and its cards' layouts, state, and scheduling data, are not modified.

- Submitting a blank required field is rejected.
- Content that would make no card is rejected.
- A valid change updates the entry and refreshes the card views.
- When the entry has more than one card, the editor says how many, and that the change shows on all of them.
- A layout that shows something of the entry only after the change gets its card then, and so does a new cloze number.
- A card whose layout no longer shows anything of the entry, or whose cloze number is gone, is kept, with its progress.

The update time of an entry's cards changes only when the content is edited.
A change to the tags alone, grading, and resetting progress leave it unchanged.

Without the entry's template, the content cannot be edited.

## Deleting Entries

The user deletes a card, or a selected group of cards, from the card views.
Deleting a card deletes its entry, with every card of that entry and their reviews.
A selection that holds several cards of one entry deletes that entry once.

Delete asks for confirmation, and the confirmation says that the entries and all their cards are deleted.
Deleting is irreversible from the user perspective.

If the user selects zero cards, the bulk delete is not available.
The deck itself is not deleted by removing its cards.
Deleting a deck deletes its entries; see DECKS.md.
