# Decks

## Scope

Covers decks: creating with defaults, editing title, notes, description, algorithm, and template,
nesting decks under other decks, and cascade delete.
It also covers how decks relate to cards, lessons, and the assistant, and the mobile app's decks.
Does not cover card browsing, reset progress, preview, lesson session flow, algorithm or template editing, or how
the assistant reads and creates decks.
Those are covered by CARDS.md, LESSON-SESSION.md, ALGORITHMS.md, TEMPLATES.md, and ASSISTANT-DATA-ACCESS.md.

## What it is

A deck is a titled collection of cards that shares one algorithm and one current template.
It can also carry optional notes and an optional description.

## Core model

- **Deck** — a titled collection with an algorithm and a current template
- **Notes** — optional text the user writes about the deck
- **Description** — optional markdown from the deck's author to the people who study it, such as credits, sources,
  and study instructions
- **Current template** — the deck's template for new cards (§Relationships)
- **Parent** — the deck a deck sits under, if any; a deck under another is its **subdeck**
- **Top-level deck** — a deck with no parent

Subdecks nest to any depth.
Each subdeck keeps its own algorithm and template; it does not take its parent's.

### Relationships

- See ENTRIES.md (§Relationships) for deck membership and an entry's own template.
- Entries added manually or generated into the deck use its current template.
- Cards do not store an algorithm of their own; they use the deck's algorithm at grade time.
- See LESSONS.md (§Lessons Overview) for lessons per deck and across all decks.

## Adding Decks

The user adds a deck by giving it a title and choosing an algorithm and a template.

See LEARNING-SETTINGS.md (§Defaults) for the algorithm and template offered when the user does not pick otherwise.
Two decks may have the same title; they remain distinct.

The title is required and at most 255 characters long.
Some characters, such as emoji, count as two toward this limit.
Leading and trailing whitespace is stripped before a title is saved.
A title that is empty or contains only whitespace is rejected.
The chosen algorithm and template must already exist; otherwise add fails and nothing is created.

Adding a deck creates no cards.
A new deck has no notes and no description.

## Editing Decks

The user can change a deck's:

- **Title**
- **Notes**
- **Description**
- **Algorithm**
- **Template**

Saving applies them together.

Notes are optional.
Leading and trailing whitespace is stripped before notes are saved.
Notes that are empty or contain only whitespace are not kept.
Notes are limited to 1,024 characters.
Some characters, such as emoji, count as two toward this limit.
Changing notes does not change the deck's cards.
It does not change how those cards are scheduled.
See ASSISTANT-DATA-ACCESS.md (§Resources) for how the assistant reads notes.

The description is optional and apart from the notes; changing one leaves the other.
It is edited as markdown source, and no screen renders it.
Leading and trailing whitespace is stripped before it is saved.
A description that is empty or contains only whitespace is not kept.
It is limited to 16,384 characters, counted as for notes.
Changing it does not change the deck's cards or how they are scheduled.
See ASSISTANT-DATA-ACCESS.md (§Resources) for how the assistant reads it.

A changed algorithm or template applies as §Relationships describes.
See ALGORITHMS.md (§What it is) for when existing scheduling numbers and card memory change.
See ENTRIES.md (§Relationships) for entries that already exist.

Invalid values are rejected on save.
The previous saved deck remains unchanged.

## Deleting Decks

Deleting a deck deletes its subdecks too, and theirs, down to the last level.
Delete asks for confirmation.
The confirmation states how many subdecks the deck has and how many cards it and its subdecks hold.
It says that the deck, those subdecks and cards, and the cards' reviews will be removed.
For a deck without subdecks or cards, it asks only about the deck.

On success:

- the deck and every deck below it are deleted
- every entry in those decks is deleted, with its cards
- every review belonging to those cards is deleted
- the user is returned to the deck list

A deck that another device moves under the deleted one at the same time is kept (§Listing and Navigation).
A subdeck that another device moves out of the deleted one at the same time is deleted with it, with its cards.

Delete is always available for an existing deck.
There is no “last deck” or default-deck protection.

Deleting a deck does not rewrite assistant conversations.
Past conversations may still refer to the deleted deck.
Lesson counts for a deleted deck disappear with the deck; other decks are unaffected.

Deleting a deck does not delete algorithms or templates.
A template that was only referenced by this deck's cards may become unlocked after those cards are gone.
A template or algorithm that was only referenced as this deck's current choice becomes free of that deck reference.

## Listing and Navigation

The deck list orders decks alphabetically by title, ignoring case; each app says how it shows subdecks.
Decks with the same title keep a fixed order among themselves.
Each entry opens that deck.

A parent that no longer exists leaves its subdecks top-level.
So does a parent that another device deletes while this one moves a deck under it.
If decks synced from two devices each end up under the other, one of them counts as top-level.
Every device picks the same one, so every device has the same tree.
An empty library with no decks is allowed.

## Desktop and Web

- The add form is a dialog.
  After a successful add, it offers a link to open the new deck.
  Changing the form again clears that success state so another add can be submitted.
- The add form also offers a parent deck; by default the new deck is top-level.
  Choosing a parent offers the parent's algorithm and template instead of the defaults.
  An algorithm or template the user already chose in the form stays.
  The chosen parent must already exist, as the algorithm and template must.
- Each deck has two tabs: **Cards**, the default, which CARDS.md covers, and **Details**, which edits the deck.
- Details also changes the **Parent deck**, and a save applies it together with the rest.
- Discard on Details restores the last saved values.
- Opening a missing or invalid deck link shows not found.

### Moving Decks

The parent picker lists every deck as an indented tree, under a "None" entry for the top level.
On Details it leaves out the deck itself and every deck below it, so a deck cannot end up inside itself.
Moving a deck moves its subdecks with it.
A save that would put a deck inside itself or one of its subdecks is rejected, for example after another device
moved decks in the meantime.
A move changes the deck's last update time.

Dragging a deck onto another deck in the list moves it, with its subdecks, under that deck.
While a deck drags, an area at the top of the list moves it to the top level when it is dropped there.
A drop onto the deck itself or onto one of its subdecks is refused, and nothing changes.
A drop that leaves the deck where it is changes nothing.
A move that fails shows its error above the list.
Dragging needs a pointer; from the keyboard, a deck moves through its parent on Details.

### Deck Tree

The deck list is in the sidebar and shows a tree: each subdeck sits indented under its parent.
The top-level decks, and the subdecks of one parent, are each in the order that §Listing and Navigation gives.

A deck with subdecks has a toggle that collapses them, and every deck below them, out of the list.
The toggle is reachable from the keyboard and says whether the deck is expanded.
Which decks are collapsed is kept on each device and does not sync.

## Mobile App

The deck list is the Decks tab, and it is flat.
Subdecks are not indented, and nothing collapses.
Decks cannot be moved: there is no parent picker, a new deck is top-level, and a save keeps the deck's parent.

- Tapping a deck opens its cards, as CARDS.md (§Mobile App) says.
- "New deck" adds a deck as §Adding Decks says, with a choice of algorithm and of template.
  A rejected title shows its error under the title, and nothing is added.
  After the add, the new deck's cards open in place of the form.
  Going back from the form discards it without asking.
- Details on a deck's cards edits the deck as §Editing Decks says.
  There is no Discard.
  Save is available once something changes.
  Leaving with unsaved edits asks whether to discard them; keeping them stays on Details.
  Each rejected field shows its error under that field.
- A change synced from another device shows in a field the user has not touched yet.
- A deck deleted on another device while its details are open says it no longer exists.
  Opening a missing or invalid deck link says the same.
- Details deletes the deck as §Deleting Decks says, in a dialog that counts the deck's subdecks and cards.
  Once deleted, the app returns to the Decks tab, without asking about unsaved edits.
  A failed delete shows its error on the details, and the deck stays.
- A library with no decks says so.
  Pulling the list down refreshes it.
  On Android, a list that could not load offers Try again.
- Algorithms are edited on the Presets screen, as ALGORITHMS.md (§Mobile App) says.
  Templates are edited on the Templates screen, as TEMPLATES.md (§Mobile App) says.
