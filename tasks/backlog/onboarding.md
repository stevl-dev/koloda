# Onboarding

Decisions from a design discussion on 2026-11-15.
Nothing here is implemented or specced yet.
The discussion predates the mobile app; how the phone fits is an open question.

## Problem

A person who has never used spaced repetition meets two unknowns at once: a new app and a new method.
First setup asks for language and color scheme, then opens the Dashboard (`docs/specs/INTERFACE-SETTINGS.md`
§First Setup).
On the desktop the Dashboard is empty: one algorithm, one template, no decks.
On the web it has sample decks, but nothing says how studying them works.

## Decided

- **Onboarding is never forced.**
  The user is not dragged into an activity after setup.
  They land on the real Dashboard and choose.
- **Availability depends on the user, not the library.**
  Onboarding is offered until the user has finished or dismissed it, whether or not decks exist.
  It works the same on the web and the desktop.
- **The intro is an ephemeral lesson.**
  It runs on built-in cards held in memory.
  It creates no deck, saves no reviews, and does not count toward today's totals or daily limits.
  Nothing of it syncs.

## Proposed, not yet confirmed

- **Invitation.**
  A dismissible panel at the top of the Dashboard:
  "New to spaced repetition? Learn how it works in 5 cards, about a minute."
  After dismissal the intro stays reachable from a permanent entry, in settings or the nav, and can be replayed.
- **Intro lesson shape.**
  1. First pass: the user grades 4–5 built-in cards.
     The grade buttons show real intervals, and a card graded "Again" returns within the lesson.
  2. "One day later…": a simulated time skip.
     The remembered cards return, and the buttons now offer longer intervals.
  3. Finish: one sentence stating the method, then a pointer to the next step:
     the sample decks on the web, "Create a deck" on the desktop.
- **Intro content.**
  Cards about the method itself, for example "What happens when you grade Again?".
  It needs authoring per interface language.
- **Hints on the first real lesson.**
  The first lesson a user ever starts, in any deck, gets one line on the grade buttons
  ("The better you remembered, the later you'll see it again"),
  and a finish screen saying when the cards return.
  This covers a user who ignored the invitation.
- **"Nothing due" state.**
  The Dashboard says when the next card is due ("Next card in 14 h") instead of showing only zeros.
- **Out of onboarding.**
  No intro slides, no forgetting-curve diagrams, no coach-mark tour.
  FSRS, algorithms, and templates are not mentioned; the seeded defaults cover a newcomer.

## Rejected

| Idea | Why |
| --- | --- |
| Forced lesson straight after setup | Users can be annoyed at being dragged into an activity |
| "Have you used Anki before?" at setup | Unneeded once the invitation is optional; users self-select on the Dashboard |
| Offering onboarding only on an empty Dashboard | Having decks says nothing about knowing how to study; it would skip the web |
| A real, persisted intro deck | Leaves a deck to delete, syncs, and affects totals and limits; a simulated skip shows cards returning |

## Open questions

- How tightly the lesson dialog is bound to persistence.
  The intro needs a mode fed from memory that saves no reviews.
  Check this before committing to the ephemeral lesson.
- Where the "finished or dismissed" state lives: per user, so it travels with sync, or per device.
- Where the permanent entry for replaying the intro sits.
- Whether the first-real-lesson hint still shows for a user who completed the intro.
- The phone: whether it gets the same invitation and intro, and its first-run starter content.
