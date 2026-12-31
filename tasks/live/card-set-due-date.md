# Set due date

Status: draft
Guides: agents/TASKS.md, docs/specs/CARDS.md, docs/specs/ALGORITHMS.md, docs/specs/STATISTICS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/FSRS-OPTIMIZER.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/HOST-COMMANDS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/ADD-HOST-COMMAND.md, crates/koloda/src/repo/sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, agents/RUST.md, apps/mobile/README.md, agents/I18N.md, agents/CSS.md, agents/VERIFY.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md
Flow: local

## Intent

Let the user set the due date of one card, or of a selection, by hand, as Anki's "Set due date" does.
Today the only change they can make to a card's schedule is resetting its progress.
Users move cards earlier before an exam, or later after a break.

Scheduled from the backlog brief `tasks/backlog/card-set-due-date.md`, read at `7b531195b`; provenance only.

Done when, on desktop, web, and the phone:

- the card's details view, and a selection in the table or the phone's list, offer "Set due date";
- it takes a number of days from today, such as `0` or `7`, or a range, such as `3-10`, that spreads the cards randomly;
- the card comes up on that day, and its next grade schedules it as usual;
- the card's history shows that the date was set by hand;
- daily totals, statistics, and the optimizer do not count that history row as a review;
- the new date and its history row reach the user's other devices;
- `docs/specs/CARDS.md` says all this, and `docs/specs/ALGORITHMS.md` says what rescheduling does to such a date.

## Scope

In: the write on both persistence owners (`crates/koloda`, `libs/db-sqlite`), the host command, the review row with no
rating, its sync, the controls on desktop, web, and the phone, the history views, the specs.
Beyond the backlog entry's areas, that adds `crates/koloda-host`, `crates/koloda-sync-proto`, and `libs/core-react`.

Out:

- Reading Anki's revlog: `anki-import` turns its "Set due date" entries into the row this task defines.
- Intervals and times in the history: `review-history-details` in the backlog.
- Lessons on cards not due yet: `lesson-review-ahead` in the backlog.
- Undo, and an assistant tool that sets due dates.

## Context

Code facts are as of `7b531195b`.

- **Write path.** The bulk reset is the closest model: `reset_cards_progress` (`crates/koloda/src/repo/cards.rs`) and
  its web twin in `libs/db-sqlite/src/lib/cards.ts`.
  It is one transaction that skips stale ids and splits sync into cohorts.
  A grade already publishes `cards.scheduling` and a `reviews` row in one commit (`submit_lesson_result`).
- **Left out of counts already.** `reviews.is_ignored` exists on every layer and nothing sets it today.
  The optimizer, the memory replay, statistics, daily totals, and the table's review columns all skip ignored rows.
- **Rating 0 is refused everywhere.** `validate_rating` in Rust and `validateReviewRating` in `libs/srs` take 1 to 4.
  The column itself has no check, so no migration is needed.
  A lesson's submit must go on refusing 0.
- **Sync.** Apply validates a pulled review by the same rule.
  An app without this change would treat a rating of 0 as `corrupt_envelope` and hold its `cold` lane there, so no
  later review would reach it until it is updated (PROTOCOL.md, Corrupt envelopes).
- **History views.** `card-reviews.tsx` in `libs/srs-react` and `card-view.tsx` on the phone show
  `FSRS_GRADES[review.rating - 1]`, which is undefined for 0.
  They read ignored rows too.
- **What a review row holds.** `due_at`, `scheduled_days`, and the memory are the card's values before the grade.
- **`scheduled_days`.** The next grade does not compute from it; ts-fsrs only copies it into the review row.
  It decides young or mature in statistics.
  The table's interval column is computed from the last grade to the due time instead.
- **New cards.** The optimizer and the replay drop a card whose first counted review is not in the New state.
  A new card turned into a review card would therefore never be trained on or recomputed.
- **Applying weights.** Without the reschedule option, it leaves `due_at` and `scheduled_days` alone.
  With it, or with a reschedule from the preset editor, `reschedule_review_cards` overwrites them on every review card.
- **Open lessons.** A submit is refused when the card's `last_reviewed_at` changed since the lesson loaded.
  Setting a due date does not change it, so a grade from a lesson already open is saved and replaces the date.
- **Days.** `getLearningDayRangeAt` in `libs/srs` and `learning_day_range_at` in Rust are twins that find the
  learning day's start, with daylight saving handled.

`tasks/DEFERRED.md` has one entry nearby: skipping a card graded or reset elsewhere before an open lesson shows it.
This task does not resolve it.

### Proposed split

The renderer picks each card's day and sends card ids with due times, so the random spread and the day arithmetic live
once, in `libs/srs`.
The repos check the cards, derive `scheduled_days`, and write the row and the schedule in one transaction.

## Open questions

Each has a proposed answer, not yet agreed.

- [ ] 1. New cards. — open.
  Proposed: leave them out, as reset does; the dialog says how many cards it changes.
  Turning them into review cards needs made-up memory, and bars them from the optimizer for good.
- [ ] 2. Cards in learning or relearning. — open.
  Proposed: they become review cards with their steps cleared, and keep their memory and lapses.
  Otherwise a card set 10 days ahead would resume a ten-minute step.
- [ ] 3. The history row. — open.
  Proposed: write one, with rating 0 and `is_ignored` set, no time, and `reviewed_at` as when the date was set.
  Its `due_at` and `scheduled_days` hold the values that were set, unlike a grade's row, which holds the ones before.
  A later reschedule would otherwise erase what the user chose.
  The history shows it as "Due date set" with the date.
  `anki-import` can write the same row with a past time.
- [ ] 4. Sync with devices on an older app. — open.
  Proposed: raise the `reviews` schema to 2, though the payload's shape stays.
  An older app then reports that it needs an update instead of a corrupt envelope.
  The cost: an existing space takes no reviews at schema 2 until its operator raises it, so how a device seals grades
  and holds only the new rows meanwhile has to be worked out first.
  The alternative is no raise, with every device updated before the feature is used.
- [ ] 5. Reschedule after a preset change. — open.
  Proposed: it moves hand-set dates too, and the spec says so.
  The user chooses it each time, though the option starts on.
- [ ] 6. The interval, Anki's `!` suffix. — open.
  Proposed: no suffix.
  `scheduled_days` always becomes the days from the last review to the new due time, never below 0, so it agrees with
  the table's interval column.
  Setting a date far ahead can then make a card count as mature.
- [ ] 7. The time of day. — open.
  Proposed: the start of the learning day that many days ahead, so the card is there all that day.
  `0` is the start of today, which makes the card due now and not overdue.
- [ ] 8. The input's limits. — open.
  Proposed: whole days from 0 to 36,500, with the range's ends in order.
  The preset's maximum interval does not limit it, since the user is overriding the preset.

## Outcome

Spec: none — not started
Review: not run
Change rounds: 0
