# Suspend cards

Status: draft
Guides: agents/TASKS.md, docs/specs/CARDS.md, docs/specs/LESSONS.md, docs/specs/STATISTICS.md, docs/specs/ALGORITHMS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/STORAGE-BUCKETS.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/HOST-COMMANDS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/ADD-HOST-COMMAND.md, agents/DB.md, crates/koloda/src/repo/sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, agents/RUST.md, apps/mobile/README.md, agents/I18N.md, agents/CSS.md, agents/VERIFY.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md
Flow: local

## Intent

Let the user suspend a card: it keeps its content, schedule, and history, and stays out of lessons until unsuspended.
Today the only ways to drop a card from reviews are deleting it and resetting it, and a reset card comes back as new.
Anki decks also arrive with suspended cards, so `anki-import` needs this first.

Scheduled from the backlog brief `tasks/backlog/card-suspend.md`, read at `48dae813e`; provenance only.

Done when, on desktop, web, and the phone:

- the card's details view, and a selection in the table or the phone's list, offer suspend and unsuspend;
- a suspended card is in no lesson, no lesson count, no "next card" time, and no due forecast;
- card views show that a card is suspended, and the table and the phone's list can filter by it;
- an unsuspended card is due by the due date it had, with its history whole;
- suspending reaches the user's other devices, and a grade made on another device does not undo it;
- `docs/specs/CARDS.md`, `docs/specs/LESSONS.md`, and `docs/specs/STATISTICS.md` say all this.

## Scope

In: the stored flag and its migration, the write on both persistence owners (`crates/koloda`, `libs/db-sqlite`), the
host command, a sync field group, the lesson and statistics queries, the controls, state, and filter on desktop, web,
and the phone, the specs.
Beyond the backlog entry's areas, that adds `crates/koloda-host` and `libs/native-host`.

Out:

- Bury, which the brief ruled out: Anki's lasts only until the next day, and import drops it.
- Suspending leeches automatically: `leech-detection` in the backlog.
- Reading suspended cards from Anki files: `anki-import` in the backlog.
- Suspending from inside a lesson, suspending a whole entry or deck at once, and an assistant tool that suspends.

## Context

Code facts are as of `48dae813e`.

- **Write path.** `reset_cards_progress` and `set_cards_due_date` (`crates/koloda/src/repo/cards.rs`) are the models,
  with web twins in `libs/db-sqlite/src/lib/cards.ts`: one transaction, stale ids skipped, sync split into cohorts.
  Both leave out New cards, which a suspend must not do.
- **Lesson queries.** In `crates/koloda/src/repo/lessons.rs` and `libs/db-sqlite/src/lib/lessons.ts`, four places pick
  cards: `lesson_new_cards`, `own_amounts`, the next due time, and the learn and review parts of the lesson's cards.
  The tag list offered at lesson start reads every card.
- **New cards of an entry.** `lesson_new_cards` takes the entry's first New card.
  The filter has to go inside its ranking, or a suspended first card would block the entry's other new cards.
- **Open lessons.** A grade is refused only when the card's `last_reviewed_at` changed since the lesson loaded.
  Suspending does not change it, so a grade from a lesson already open is saved, and the card stays suspended.
- **Statistics.** `crates/koloda/src/repo/statistics.rs` and its web twin count states, young and mature, the forecast,
  overdue, distributions, and cards added in separate queries.
  The assistant reads the same figures.
- **Optimizer and rescheduling.** The optimizer and the memory replay read reviews, and `reschedule_review_cards`
  (`crates/koloda/src/repo/algorithms.rs`) moves the due time of every review card.
- **Sync.** `cards` is at schema 1 with the groups `create`, `scheduling`, and `reset`.
  `entries.tags` is the closest model: an update group added at schema 2, left out of the create, and sent beside it
  in the same commit when it has a value.
  Heal rebuilds each group from its row (`crates/koloda/src/repo/sync/heal.rs`), and so do backfill and Add.
- **Spec size.** `docs/specs/CARDS.md` is 93 bytes under the 16 KB limit of a help topic, so a section has to move to
  another spec before this one fits.
- **Selection bar.** The table's selection bar already wraps at the default window size.

`tasks/DEFERRED.md` has one entry nearby: skipping a card graded or reset elsewhere before an open lesson shows it.
This task does not resolve it.

## Open questions

The human agreed to all of them.

- [x] 1. How it is stored. — agreed.
  A column `cards.is_suspended`, 0 or 1, 0 by default, apart from the card's state.
  A fifth state would lose the state to return to, and the state belongs to the algorithm.
- [x] 2. The sync group. — agreed.
  A new update group `cards.suspended`, which raises `cards` to schema 2, as `entries.tags` did for entries.
  Inside `cards.scheduling`, a grade on another device would undo a suspend.
  A space that exists already holds suspend changes back until its operator raises `cards` to 2.
  The alternative is adding it in place at schema 1, which means setting up every space again (PROTOCOL.md, Rulings 27).
- [x] 3. Statistics. — agreed.
  The collection counts suspended cards as a figure of their own, outside the states and young and mature,
  as Anki does.
  The forecast, due today, overdue, and the distributions leave them out.
  Past reviews and cards added still count them.
- [x] 4. Resetting a suspended card, or setting its due date. — agreed.
  Both work and leave it suspended; only unsuspend ends it.
- [x] 5. Applying weights and rescheduling. — agreed.
  Suspended cards are included like any other, and their reviews still train the optimizer.
  Their memory and due date then fit the preset when they are unsuspended.
  This means a reschedule can move a suspended card's due date.
- [x] 6. A suspended card and its entry's other cards. — agreed.
  Only the chosen card is suspended, and a lesson offers the entry's next new card in its place.
- [x] 7. How it shows. — agreed.
  A "Suspended" mark beside the card's state, which stays visible, and a filter group with "Suspended" and
  "Not suspended".
  The due filter goes on reading the due date alone, so a suspended card can match "overdue".
- [x] 8. A mixed selection. — agreed.
  One button: "Suspend" while any selected card is not suspended, and "Unsuspend" when all of them are.
  Neither asks for confirmation, since both can be undone, and the selection stays.

## Progress

- `docs/specs/CARDS.md` outgrew the 16 KB limit of a help topic with the new section.
  Its table section moved to `docs/specs/CARDS-TABLE.md`, under headings of its own, and the pointers with it.
- The random histories in `crates/koloda-sync` have a "suspend" step.
- A review in a new session found two layout faults and three nits, all fixed (Outcome).
  No app was run after those fixes.
- 300 random histories of each kind passed at seed 910000 before the fixes, which change only comments in sync code.
- Measured from the font, a state and the "Suspended" mark need 142 to 186 px in English and 198 to 262 px in Russian.
  The table's State column has 112 px at most, so the two no longer wrap, and the column grows when a page shows a
  suspended card.
- On the phone, the state, the mark, and the due time need about 350 dp in English and 380 dp in Russian, and a 360 dp
  wide phone has 328 dp.
  That is an estimate from a similar font, so the line wraps where it does not fit.

App checks to add at Archive, to `tasks/CHECKS.md`:

- Web and desktop, in English and in Russian: with a New card and a graded one selected in the table, "Suspend" marks
  both beside their state, their rows stay as tall as the others, the selection stays, and the button reads "Unsuspend".
- Web and desktop: the "Suspended" and "Not suspended" filters each show their cards.
- Web and desktop: suspending a due card takes it out of the Dashboard's counts and the forecast, and Statistics counts
  it as suspended; unsuspending brings it back with its due date.
- Web and desktop: with the first of an entry's two new cards suspended, a lesson offers the second.
- Android phone and iPhone, in English and in Russian: a suspended graded card's row shows its state, the mark, and the
  whole due time; the card's view, a mixed selection, and the filter work as on desktop.
- Desktop and phone: a card suspended on one shows suspended on the other after a sync, and a grade there from a lesson
  that was already open leaves it suspended.
- Two devices, in a space whose `cards` are at schema 1: a suspend on A does not show on B until `cards` is raised to 2
  with `koloda-server write-schema`.

The same phone checks go to `apps/mobile/DEVICE-CHECKS.md`, whose selection check there also gains "Suspend".

## Outcome

Spec: none — not started
Review: blocking 2 (a suspended card's row in the table was taller than the others, since the mark wrapped below the state; a small phone cut off the due time in a suspended card's row), nit 3 (the suspend button's icon was larger than those beside it on a card's details; the sync notes did not count the suspend envelope, and a test helper had lost its comment; one Markdown line past 120 characters), all fixed
Change rounds: 0
