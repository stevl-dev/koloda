# Templates

## Scope

Covers template structure, fields, layout, locking, adding, cloning, editing, and deleting.
Does not cover how entries store content and which cards they make, how lessons render fields during study, or
learning settings defaults UI.
Those are covered by ENTRIES.md, LESSON-SESSION.md, and LEARNING-SETTINGS.md.

## What it is

A template defines the shape of card content and how that content appears during study.
It has a title, optional notes, a list of fields, and a list of layouts.
Each layout maps fields to study operations, so one template can be studied in more than one way.
Decks and entries reference templates.
See ENTRIES.md (§Relationships) for how an entry keeps its template, and each of its cards its layout.

## Core model

- **Template** — named content shape used by entries
- **Notes** — optional text the user writes about the template
- **Field** — one content slot: title, type, and whether it is required
- **Layout** — one way to study the template's fields: a title and an ordered list of layout items
- **Layout item** — one study presentation of a field: which field, and which operation
- **Lock** — whether any entry currently uses the template

### Relationships

- Every template has at least one field and at least one layout.
- Every layout has at least one layout item.
- Each layout item points at a field that exists on the same template.
- No field has more than one layout item in the same layout.
  A layout may leave a field out.
- Each layout keeps its identity when it is renamed or reordered.
- See ENTRIES.md (§Relationships) for an entry's own template and a card's own layout.
- Lock is derived from the entries that use the template; see §Locking.

## Fields

Each field has:

- a title
- a type — **text** or **markdown**
- a required flag

Fields can be reordered.
Adding a field also adds its layout item, with the **display** operation, to every layout.
Removing a field also removes its layout items.

## Layout

Each layout has a title, required and at most 255 characters long.
Leading and trailing whitespace is stripped before a layout title is saved.
A new template's layout is titled "Card 1", in the interface language.

A card is studied with its own layout; which layouts make a card of an entry is in ENTRIES.md (§Cards of an Entry).

The editor lists every layout, in order, and edits each one.

- Adding a layout gives it every field, the first displayed and the rest revealed.
  It is titled "Card N", where N is its place in the list, in the interface language.
- A layout can be renamed, moved up or down, and removed.
  The last layout cannot be removed.

A layout is an ordered list of items.
Each item shows its field with an operation the user chooses: **display**, **reveal**, **type**, or **cloze**.
A layout with a cloze item is a cloze layout; it has at most one (ENTRIES.md §Cloze Deletions).
What each operation does during study is in LESSON-SESSION.md (§Field Operations).

Layout order is independent of field order.
Reordering fields does not reorder layout items, and the reverse is also true.

Layout items can be reordered.
Their operations can be changed at any time, including when the template is locked, within §Locking.
An item can be removed from one layout, and a field the layout leaves out can be added back, as a displayed item at
the end.
A layout's last item cannot be removed.
An item cannot move to another field.

## Locking

A template is locked when at least one entry uses it.
It is unlocked when no entries use it.
The editor shows the current lock status.

While locked:

- Existing fields cannot be removed.
- Existing fields cannot change type or required.
- Existing layouts cannot be removed, since their cards hold review history.
  A layout added since the last save can still be removed.
- Existing layouts cannot become cloze layouts or stop being one.
- Field titles can still be changed.
- The template title can still be changed.
- Notes can still be changed.
- Fields and layouts may still be reordered.
- Layouts may still be added and renamed, and their items added, removed, reordered, and given other operations.
- The template cannot be deleted.

While unlocked, fields and layouts can be edited freely, subject to §Relationships.

Saving a locked template rejects removing existing fields or layouts, or changing a field's type or required flag.

Saving a locked template creates the cards its layouts now make: each card an entry's content makes and does not have
yet (ENTRIES.md (§Cards of an Entry)).
A new layout gets its cards this way, and so does a layout that a change of items lets show something more.
No card is removed: a layout that no longer shows anything of an entry keeps its card.
The new cards are New, and come before the save is done; on another device they arrive with the template's change.
An entry another device adds before it has the template's change gets no card of a new layout from that change;
the next save of the template that changes its fields or layouts creates it.
Before the save, the editor says how many cards it will create, when that is any.

## Adding Templates

The user adds a template by giving it a title.
Two templates may have the same title; they remain distinct.
The new template starts from the built-in default shape: two required text fields ("Front" and "Back"),
and one layout ("Card 1") with Front displayed and Back typed.
The field and layout titles are in the interface language when the template is added.
Changing the language later does not rename them.
A new template has no notes.

## Cloning Templates

The user can clone any template, including a locked one.
Clone asks for a new title and copies the source fields and layouts into an independent template.
It does not copy entries, cards, decks, lock status, or notes from the source.

The clone starts unlocked if it has no entries of its own.

## Editing Templates

The template editor shows timestamps, title, notes, lock status, fields, layouts, and actions.
Saving persists title, notes, fields, and layouts together.

The template title is required and at most 255 characters long.
Some characters, such as emoji, count as two toward this limit.
Leading and trailing whitespace is stripped before a title is saved.
A title that is empty or contains only whitespace is rejected.
Empty field titles are allowed.

Notes are optional.
Leading and trailing whitespace is stripped before notes are saved.
Notes that are empty or contain only whitespace are not kept.
Notes are limited to 1,024 characters.
Some characters, such as emoji, count as two toward this limit.
Changing notes does not change fields or layouts.
It does not change lock status.
See ASSISTANT-DATA-ACCESS.md (§Resources) for how the assistant reads notes.

When the template is locked, the editor disables changing field type and required,
hides add-field and remove-field controls, and offers no removal of a stored layout.
It still offers every operation; saving a layout that became or stopped being cloze shows why it is refused.
Everything else stays editable, as §Locking lists.
Remove-field is also hidden while only one field is left.
The learning settings default template can be edited while it remains the default.
See LEARNING-SETTINGS.md (§Defaults).

## Deleting Templates

Delete asks for confirmation.
On success the user is returned to the templates list.

Delete is unavailable when any of these is true:

- the template is locked (entries still use it)
- the template is the learning settings default template; see LEARNING-SETTINGS.md (§Defaults)
- any deck currently uses the template

Each blocked reason is explained to the user.

Deleting a template does not delete decks or entries;
those references must be cleared first by changing or removing them elsewhere.

## Desktop and Web

- The add and clone forms are dialogs.
  After a successful add, the dialog offers a link to open the new template.
  Changing the title again clears that success state so another add can be submitted.
  After a successful clone, it offers a link to open the clone.
- Discard in the editor restores the last saved values.

## Mobile App

The templates are on a Templates screen, opened from the More tab, in the order they were added.

- Tapping a template opens its editor, titled with the template.
  Pulling the list down refreshes it.
  On Android, a list that could not load offers Try again.
- The editor edits the template as §Editing Templates says.
  There is no Discard.
  Save is available once something changes, and leaving with unsaved edits asks whether to discard them.
  It shows the timestamps, the title, the notes, the lock status, the fields, and the layouts.
- Each field row edits its title, its type, and its required flag, and the field can be removed.
  "Add a field" adds a field as §Fields says.
- Each layout has its title, moves up and down, and can be removed, as §Layout and §Locking say.
  "Add a layout" adds one as §Layout says.
- Each layout row shows its field's title, chooses its operation, and can be removed while the layout has another.
  Each field the layout leaves out has a row that adds it back.
- On a locked template, the editor says how many cards the save will create, as §Locking says.
- Fields and layout rows reorder as §Fields and §Layout say, locked or not.
  A layout row moves only within its own layout.
  A long press on a row's handle lifts the row, and a drag moves it within its own list; the other rows make room.
  A drag that starts before the row lifts scrolls the screen instead.
  A screen reader moves a row up or down from its handle instead of dragging.
  With motion suppressed, the other rows take their new places without moving there.
- While the template is locked, the editor disables and hides controls as §Editing Templates says.
- Each rejected part shows its error under that part.
  A save the app refuses, such as removing a field from a template that has since become locked, shows its error
  at the top of the editor, and the template stays as it was.
- A change synced from another device shows in a part the user has not touched yet.
  The title, the notes, and the fields and layouts together are each one part.
- A template deleted on another device while its editor is open says it no longer exists.
- "New template" on the Templates screen adds a template as §Adding Templates says.
  After the add, the new template's editor opens in place of the form.
- Clone on the editor clones the template as §Cloning Templates says, and then opens the clone's editor the same way.
- A rejected title shows its error under the title, and nothing is added.
  Going back from either form discards it without asking.
- The editor deletes the template as §Deleting Templates says, asking first, and then returns to the Templates screen.
  While delete is unavailable, the editor says why.
  A failed delete shows its error on the editor, and the template stays.
