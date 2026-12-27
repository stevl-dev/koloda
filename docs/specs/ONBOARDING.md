# Onboarding

## Scope

Covers how a newcomer is introduced to studying: when onboarding is offered, the intro dialog and its invitation,
skipping, the intro lesson's two passes and finish, and the grade hints on a first real lesson.
First setup itself is INTERFACE-SETTINGS.md (§First Setup).
The lesson dialog the intro runs in, its phases, grading, and learn-ahead are LESSON-SESSION.md.

## What it is

A person who has never used spaced repetition meets a new app and a new method at once.
Onboarding offers them a short intro lesson on a few built-in cards about the method itself.
It shows the grade buttons, a card graded "Again" coming back, and cards returning later with longer intervals.

The intro is a lesson held in memory.
It leaves nothing behind: no deck, no card, no review, and no count toward today's totals or daily limits.
Nothing of it syncs.

## Core model

- **Onboarding state** — whether this device offers the intro: offered, skipped, completed, or none
- **Intro** — the intro lesson, run in the lesson dialog on built-in cards
- **Invitation** — the intro dialog's first screen, before any card
- **First pass** — the intro's first run through its cards
- **Second pass** — the intro's run through the same cards after simulated time
- **Finish screen** — the intro's last screen, after the second pass
- **Grade hints** — the lines a first real lesson adds for a user who did not finish the intro

### Relationships

- The onboarding state belongs to the device, not the library.
  It does not sync, and another device of the same user keeps its own.
- Only a first setup that starts fresh offers the intro.
  A device that joins a sync space at first setup has no onboarding state and never offers it.
  A device set up before onboarding existed has none either.
- Whether the library has decks does not change whether the intro is offered.
- The intro uses the default algorithm with its default settings.
  Its intervals are the ones a real card would get.

## Offering the Intro

While the onboarding state is offered, the intro dialog opens by itself whenever the Dashboard opens.
Right after a fresh first setup, the app lands on the Dashboard, so the dialog opens at once.

The dialog never opens over a lesson that is already open.
It opens once that lesson closes.

The state changes only by skipping or finishing the intro.

- Skipping makes it skipped.
- Going to another page of the app before the finish screen skips it too, since that closes the intro
  (LESSON-SESSION.md (§Phases)).
- Reaching the finish screen makes it completed.
- Quitting the app during the intro leaves it offered, so the dialog opens again at the next start.

Once skipped or completed, the intro is not offered again, and there is no way to replay it.

## Invitation

The dialog opens on the invitation, not on a card.
It asks whether the user is new to spaced repetition and offers to show how it works on a few cards.

- Start begins the first pass.
- Skip closes the dialog and skips the intro.
- Escape and the dialog close control also skip it.

## First Pass

The first pass shows every intro card once, as a lesson does (LESSON-SESSION.md (§Studying)).
The grade buttons show the real intervals for each grade.

A card graded "Again" comes back within the first pass.
A card given any other grade waits for the second pass.

Closing the dialog during either pass asks for confirmation, as a lesson does (LESSON-SESSION.md (§Early Termination)).
A confirmed close skips the intro.

When the first pass ends, the dialog says that time passes and each card comes back when it is due.
Continue starts the second pass.
Closing the dialog there skips the intro without asking.

## Second Pass

Time is simulated: each card comes back as if its own due date had come.
Every card from the first pass returns, whatever its grade, including one graded "Easy".
The grade buttons now offer longer intervals than in the first pass.

The simulated time touches only the intro's cards.
The day, today's totals, and every real card stay as they are.

## Finish Screen

After the second pass, the finish screen states the method in one sentence:
the better the user remembers a card, the later they see it again.
It then points at the next step.

- A library with decks points at picking a deck on the Dashboard and starting a lesson.
- A library with no decks points at creating a deck on the Decks page.

Reaching the finish screen completes the intro, even if the user closes the dialog right away.
A load failure in the intro ends it with an error instead of the finish screen; closing it then skips the intro.

## Grade Hints

A user who skipped the intro still gets help on their first real lesson, in any deck.

- While cards are graded, a line under the grade buttons says the better they remembered, the later they see it.
- The completion screen also says when the first of the cards graded in that lesson comes back.
  It leaves that out when the card is already due.

The hints belong to the first real lesson that reaches its cards on the device.
They stay for that whole lesson, and no later lesson shows them.
Quitting the app during that lesson leaves them for the next one that reaches its cards.

There are no hints in these cases:

- The intro was completed.
- The device has no onboarding state, so it was never offered the intro.
- The lesson is the intro itself.

## Mobile App

The phone has no onboarding.
It never offers the intro, whatever the device's first setup.
