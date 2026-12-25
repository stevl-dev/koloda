# Lost progress fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/LESSON-SESSION.md, docs/specs/ALGORITHMS.md, docs/specs/MEDIA.md, docs/specs/ONBOARDING.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/FSRS-OPTIMIZER.md, docs/decisions/MEDIA-STORAGE.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/MOBILE-HOST.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda/src/repo/sync/README.md, crates/koloda/tests/cases/README.md, crates/koloda/tests/repo-cases/README.md, libs/srs-react/README.md, apps/mobile/README.md, agents/RUST.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/DECISIONS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Stop lessons, preset changes, and the file cleanup from undoing or losing study progress and card files.

- LESS-2 to LESS-7 come from the audit report `tmp/audits/lesson-screens.md`, CORE-1 and CORE-3 from
  `tmp/audits/koloda-core.md`, and SRS-1 and SRS-2 from `tmp/audits/srs.md`.
  All three audited `3d155595` on 24 December 2026.
- Triage read the cited code again at `af2fea6c`, where this task branches; all ten hold.
  It ran no test.
- The audit reproduced each finding but LESS-7, a product decision, with a failing test.
  It tried every fix below except the ones marked "not tried".
- Line numbers below are at `af2fea6c`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the reports.

Done when:

- a lesson left open on one device does not undo a grade or a reset made elsewhere in the meantime;
- closing a lesson keeps every grade the user gave in it;
- Back asks before it ends a lesson, as Escape does, and a lesson never stays open out of sight;
- a card graded "Again" comes due as long after the grade as its button said;
- moving a deck to a preset with the same weights changes no card and sends none;
- an app that restarts while a space is still downloading keeps its card files;
- a reschedule never brings a review card back in less than a day.

## Scope

In: every finding below.
Out:

- CORE-2 and SRS-3, two Later findings about odd preset weights (a weight past f32, and weights pasted with a byte order
  mark). Neither loses anything; they stay in their reports until they are triaged;
- the reports on the assistant's writing tools, the phone host, the sync engine, protocol, and server;
- a lesson whose cards were rescheduled, or whose deck changed its preset, while it was open: the grade still counts from
  the memory the lesson loaded. The card's last review is unchanged, so the check of item 1 does not see it;
- grades still waiting when the whole app quits: the desktop's close handshake waits for conversations only.
  A save takes milliseconds, and offline saves no longer wait (`1a368878`);
- schedules that were already overwritten: nothing records the lost value. The reviews are all kept.

### Should-fix

- LESS-2. Risk, Should-fix: a lesson left open undoes what was done to its cards elsewhere in the meantime.
  Decision: fixed by item 1, per question 2.
  - A lesson loads its cards once, at Start (`libs/srs-react/src/lib/lessons/use-lesson-session-core.ts:65-81`), and grades
    each from that copy (`lesson-reducer.ts`, `gradeSelected`). Sync goes on behind it, and nothing tells the lesson.
  - The save writes the whole schedule without looking at the stored one (`crates/koloda/src/repo/lessons.rs`,
    `submit_lesson_result`; `libs/db-sqlite/src/lib/lessons.ts`, `submitLessonResult`). Sync then carries it everywhere.
  - Example: a card last seen 100 days ago is forgotten on the phone, so it is due in 6 days with one lapse.
    In the evening the open lesson on the computer grades it "Good". It is now due in 442 days with no lapse, on both.
  - A card reset made meanwhile is undone the same way.
  - The review holds the card's `last_reviewed_at` from before the grade, so a store can tell.
- LESS-3. Risk, Should-fix: Back takes the lesson away without ending it.
  Decision: fixed by item 3, per question 3.
  - The dialog belongs to the Dashboard route (`libs/app-react/src/lib/routes/_.dashboard.tsx`), but its state is in a global
    store. The mouse's Back button, the browser's Back, and the desktop's own Back key (`apps/electron/src/window.ts`) change
    the page under it.
  - The dialog disappears without asking, though LESSON-SESSION.md §Phases says a lesson being studied asks first.
    The lesson stays open in the store and comes back with the same card when the user returns.
  - In between, the user can edit, reset, or delete its cards, and the lesson goes on with the old ones (LESS-2).
    A result being saved when the page went away is sent again on return, so the grade is in the history twice.
    The cards and counts it changed are not refreshed, since only closing does that.
  - The phone does both halves right: it asks (`apps/mobile/src/lesson/use-leave-confirmation.ts`), and leaving the screen
    closes the lesson (`lesson-screen.tsx`).
- CORE-1. Risk, Should-fix: pointing a deck at a preset with the same weights rewrites every graded card, and can undo a
  grade made on another device.
  Decision: fixed by item 8.
  - `store_replayed_memories` (`crates/koloda/src/repo/algorithms.rs:321`) skips a card that already holds the replayed
    memory, but compares for exact equality. The crate computes in f32 and ts-fsrs stores f64 rounded to 8 decimals, so the
    two are never equal for a card the app graded.
  - Reached from a deck save (`decks.rs:440`), a preset delete (`algorithms.rs:641`), a save of changed weights (`:250`),
    applying optimized weights (`:416`), and the sync repair (`sync/repair.rs:234`).
  - It is the usual case: a new preset starts from the default weights and a clone copies them.
  - The deck save then sends the schedule of every graded card with a new stamp. A grade another device made before that and
    had not synced yet loses to it on both devices. The card goes back to its earlier due time; its review stays.
  - Measured: 40 of 40 graded cards were sent, and none should be. The largest real difference between the two computations
    over 9,775 histories was 2.4e-4, relative.
  - The guard is from `88e6a394`; deck moves and preset deletes reach it since `36905ca7`.
- CORE-3. Risk, Should-fix: opening the app while a space is still downloading deletes the card files whose entries have
  not arrived yet.
  Decision: fixed by item 9.
  - Every app start removes the images, audio, and video that no entry names and that are over a day old
    (`crates/koloda/src/repo/attachments.rs:169`, `sweep_attachments`).
  - Two choices delete all entries, keep the files, and then download the entries page by page: continuing after the server
    was restored in place of every device's data (`sync/authoritative.rs`), and Replace on joining (`sync/join.rs`,
    `replace_with_space`). PROTOCOL.md §Joining says the arriving entries reuse the files.
  - An app closed during that download and opened again finds almost no entries, so it deletes almost every file.
    A phone downloads only while the app is open, and the system closes apps in the background.
  - A file the restored server lacks is then lost, for good if no other device has it. The others download again.
  - Reproduced after a restore. Replace sets the same `is_bootstrapping` flag, by reading.
- SRS-1. Spec violation, Should-fix: a reschedule gives review cards less than a day, which grading never does.
  Decision: fixed by item 10.
  - `crates/koloda/src/domain/reschedule.rs:66` has no minimum. The scheduler has one, `graduatingInterval: 1`
    (`libs/srs/src/lib/algorithms-fsrs.ts:204`), so a graded card is in review only with a day or more.
  - FSRS-OPTIMIZER.md §Ruling: the interval must equal what ts-fsrs gives, "as `createFSRSScheduler` configures it".
  - Raising retention from 90 to 95 did it to 14 of 599 review cards, 90 to 99 to 297, and 17 of those came back within an
    hour.
  - Two shared cases pin today's behavior (98 seconds and two hours), so they change.
  - Introduced by `58c40711`.

### Later

- LESS-4. Risk, Later: a fraction typed as a lesson amount ends the lesson with an error.
  Decision: fixed by item 6.
  - `lesson-init-amount-input.tsx` sets no number format, so 1.5 stays 1.5. The desktop's core takes whole amounts only, and
    the lesson ends with a load error. The phone parses whole numbers already.
- LESS-5. Risk, Later: a swipe that the system interrupts still grades the card.
  Decision: fixed by item 7.
  - `apps/mobile/src/lesson/swipeable-card.tsx:91` ignores `canceled`, which the gesture library sets when the system takes
    the touch away mid-drag (`react-native-gesture-handler` 3.3.0, `src/v3/hooks/callbacks/eventHandler.ts:51`).
    A call that comes up while a card is dragged far enough grades it, and a grade cannot be undone.
  - Read from the library's code, not seen on a phone. Introduced by `eb7ebc8d`.
- LESS-6. Spec violation, Later: a card that was on screen for a while comes due sooner than its button says.
  Decision: fixed by item 5.
  - The four grades are worked out when the card appears (`lesson-reducer.ts`, `moveToNextCard`), so the due time and the
    review's `reviewed_at` count from then. "Again" with a one-minute step after two minutes of thinking is due at once.
  - LESSON-SESSION.md §Grading: "Each button shows how soon the card would be due if that grade is chosen."
- SRS-2. Risk, Later: a clock set back during a lesson loses a grade.
  Decision: fixed by item 4.
  - `gradeSelected` can record a negative time, which every host refuses (`validation.reviews.time`).
  - ts-fsrs refuses a last review in the future. When the next card was already graded in this lesson, `getCardGrades`
    (`libs/srs/src/lib/cards.ts:81`) throws inside the reducer, and the grade before it is not recorded.

### Product decision

- LESS-7. Product decision, Later: closing a lesson throws away grades that are still being saved.
  Decision: fixed by item 2, per question 1.
  - LESSON-SESSION.md §Persisting Results says so on purpose, but no message tells the user that something still waits.
  - A save waits up to five seconds while sync writes a large download. A user who grades the last cards fast and presses
    Enter on "Close" then loses them.
  - The waiting results are complete, so nothing speaks against saving them.

### Resolved deferred entries

None. The three reports list none.

## Open questions

- [x] 1. LESS-7: save the waiting grades when a lesson closes, and change the spec? — Yes (human, 2026-12-25).
- [x] 2. LESS-2: what does the lesson do with a card that was graded or reset elsewhere? — Refuse the save and mark it
  failed, as any failed save (human, 2026-12-25). The user may still grade cards for nothing. Skipping them before they
  are shown needs a new query on all three hosts, and could be a later task.
- [x] 3. LESS-3: what does Back do on the desktop and web while a lesson is open? — While cards load or are studied, Back
  asks and stays on the Dashboard, and "End session" closes only the dialog (human, 2026-12-25).
  In the other phases Back leaves the page, which closes the lesson.

## Plan

- [x] 1. Refuse a grade that does not build on the stored card (LESS-2)
  Goal: both stores refuse a lesson result whose review's `last_reviewed_at` is not the card's stored one, inside the
  transaction that would save it, with `db.update` and a detail that says the card changed since the lesson loaded it.
  - Rust: `submit_lesson_result` in `crates/koloda/src/repo/lessons.rs`. TypeScript twin: `submitLessonResult` in
    `libs/db-sqlite/src/lib/lessons.ts`. A missing card keeps today's result.
  - When a save fails, the lesson drops the copies of that card that learn-ahead added and that are not on screen yet
    (`resultUploaded` in the reducer), since a grade on them builds on the unsaved one and would be refused too.
    Not tried by the audit.
  - LESSON-SESSION.md §Persisting Results says that a result for a card graded or reset elsewhere since the lesson loaded it
    is not saved and shows as failed.
  - Tests: a shared repo case for a card graded meanwhile and one for a card reset meanwhile, in
    `crates/koloda/tests/repo-cases/lessons.json`; an engine test in `crates/koloda-sync/tests/engine/` where a second
    device's grade survives a lesson left open; a reducer test for the dropped copies.
  Constraints: six shared repo cases, four `koloda` tests, and four `koloda-sync` tests save reviews that do not follow from
  their card; give them data that does, and do not loosen the check. The random histories already pass the stored value
  (`crates/koloda-sync/tests/engine/histories/writes.rs`). Pulled rows do not go through this write.
  Done when: the new tests fail on the old code and pass; the `koloda`, `koloda-sync`, `db-sqlite`, and `srs-react` tests,
  `bun run check:docs`, and `bun run check:changed` pass.
  Commit: Refuse a grade that does not build on the stored card
  Depends on: none

- [x] 2. Save the waiting grades when a lesson closes (LESS-7)
  Goal: every graded result is saved, whether or not the lesson or its screen is still there. Not tried by the audit.
  - `useLessonUploader` hands each result to TanStack Query as soon as it is queued, instead of after the one before it is
    settled. The mutations share one `scope`, which runs them one at a time and in order
    (`@tanstack/query-core` 5.90.9, `src/mutationCache.ts`, `canRun`), and they go on after an unmount.
  - The callbacks go in the mutation's options. Those of a `mutate` call are dropped when the component unmounts or another
    result follows.
  - Closing still clears the reducer's queue and log. A late answer from a closed lesson must not settle a result of the next
    one, whose indexes start at 0 again, so settling identifies the result and not only its index.
  - The refresh of cards and reviews runs once the last waiting result is saved or failed, also after the screen is gone:
    in `use-lesson-close.ts` and in the phone's `lesson-screen.tsx`. With nothing waiting it runs at once.
  - LESSON-SESSION.md: §Persisting Results says that closing goes on saving what is waiting; §Core model and §Early
    Termination still read right. CACHE-REFRESH.md says that a lesson refreshes once, when it is closed and its grades
    are saved.
  - Tests in `lesson-uploader.test.tsx` and `use-lesson-session.test.tsx`: three grades and a close while the first save hangs
    end with three saves in order and one refresh after the last; an answer that comes after the next lesson opened leaves
    that lesson's dots alone. One in `lesson-screen.test.tsx` for the phone.
  Constraints: one save at a time and no automatic retry, as now. The intro's second pass still waits for an empty queue.
  Done when: the new tests fail on the old code and pass; the `srs-react` and mobile tests, `bun run check:docs`, and
  `bun run check:changed` pass.
  Commit: Save the waiting grades when a lesson closes
  Depends on: none
  Note: the review found that a mutation `scope` holds the waiting saves back while the window is hidden, which `main` did
  not do (blocking, LESSON-SESSION.md §Persisting Results). They now wait for one another in a promise chain of our own
  (`lastLessonSave` in `lesson-uploader.tsx`), and the refresh waits for its end.

- [x] 3. Ask before Back ends a lesson (LESS-3)
  Goal: on the desktop and web, Back while cards load or are studied opens the lesson's own confirmation and stays on the
  page, and a lesson closes when its page goes away for any reason.
  - Close: an effect cleanup in `use-lesson-session.ts` calls `closeLesson` when the lesson is open. The audit tried this.
  - Ask: a hook called from the Dashboard route, as the phone calls `useLeaveConfirmation` from its route, uses the router's
    `useBlocker` and dispatches `requestLessonTerminationAtom`. The audit did not try this half.
  - LESSON-SESSION.md §Phases names Back beside Escape and says that leaving the page closes the lesson.
  - Tests: the real dialog on a route asks on Back and keeps its card; ending there leaves no open lesson; a lesson whose page
    unmounts is closed, and a grade on its way is saved once.
  Constraints:
  - Pass `enableBeforeUnload: false`. It defaults to true, which would keep the desktop window from closing, and a click on a
    web link on a card would fire it.
  - Block only the `BACK` action. After a blocked pop the installed `@tanstack/history` 1.133.28 always goes one step
    forward to undo it (`src/index.ts`, `onPushPopEvent`), which is wrong for Forward. Forward leaves the page, and so closes
    the lesson.
  - Memory history does not run blockers on Back, so the test needs a browser or hash history.
  - The cleanup must read the rendered open state, not the store. In development, StrictMode runs it once right after mount,
    when the Dashboard may just have opened the intro (`use-lesson-intro-onboarding.ts`).
  - `Lesson` renders without a router in tests, so `useBlocker` stays out of it.
  Done when: the new tests fail on the old code and pass; the `srs-react` and `app-react` tests, `bun run check:docs`, and
  `bun run check:changed` pass.
  Commit: Ask before Back ends a lesson
  Depends on: 2
  Note: the review found that Back on the intro's invitation now skips the intro for good, which ONBOARDING.md did not say
  (blocking, `agents/FUNCTIONAL-SPECIFICATIONS.md` §Principles, Living document), and that the test let the save finish
  before the page went (nit, this item's Tests). The spec says it now, and the test holds the save back.

- [x] 4. Keep a grade when the clock is set back (SRS-2)
  Goal: a clock that goes back during a lesson costs no grade.
  - `gradeSelected` records a time of at least 0.
  - `getCardGrades` (`libs/srs/src/lib/cards.ts`) grades at the card's last review when the clock is before it, so no time has
    passed since, as the optimizer's replay counts it.
  - Tests: the time in `lesson-reducer.test.ts`, and a last review in the future in the `libs/srs` card tests.
  Constraints: with a clock that runs forward, nothing changes.
  Done when: the new tests fail on the old code and pass; the `srs` and `srs-react` tests and `bun run check:changed` pass.
  Commit: Keep a grade when the clock is set back
  Depends on: none

- [x] 5. Count a grade from the moment it is given (LESS-6)
  Goal: the due time and `reviewed_at` of a grade count from the grade, and the buttons show intervals that are current when
  they appear.
  - The reducer works the grades out again in `cardSubmitted`, for the labels, and in `gradeSelected`, for what is saved.
    The audit tried the first only, which leaves a card with only display fields as it was, and the time spent reading the
    answer.
  - Tests in `lesson-reducer.test.ts`: "Again" with a one-minute step is due one minute after the grade, after two minutes on
    screen, after two more on the revealed answer, and for a card with only display fields.
  Constraints: existing tests that keep the grades from before the reveal (`lesson-reducer.test.ts`,
  `use-lesson-grade-hint.test.tsx`) change their expectation, not the rule. The time on screen still counts from when the
  card appeared.
  Done when: the new tests fail on the old code and pass; the `srs-react` and mobile tests and `bun run check:changed` pass.
  Commit: Count a grade from the moment it is given
  Depends on: 4

- [x] 6. Take only whole numbers as lesson amounts (LESS-4)
  Goal: `lesson-init-amount-input.tsx` passes `WHOLE_NUMBER_FORMAT` from `@koloda/ui` as `formatOptions`, as the other
  whole-number fields do.
  - Test beside the file: a typed 1.5 does not end up as a fraction in the lesson's amounts.
  Constraints: none.
  Done when: the new test fails on the old code and passes; the `srs-react` tests and `bun run check:changed` pass.
  Commit: Take only whole numbers as lesson amounts
  Depends on: none

- [x] 7. Grade nothing when a swipe is interrupted (LESS-5)
  Goal: `onDeactivate` in `swipeable-card.tsx` treats a canceled drag as one that was too short, so the card springs back.
  A `// WHY:` comment says that the system can take a touch away.
  - Test in `apps/mobile/src/lesson/`: a canceled drag past the distance does not call `onSwipe`, and a finished one does.
  Constraints: the swipe distance and animations stay.
  Done when: the new test fails on the old code and passes; the mobile tests and `bun run check:changed` pass.
  Commit: Grade nothing when a swipe is interrupted (body: `Escapes: eb7ebc8d`)
  Depends on: none

- [x] 8. Leave cards alone when a new preset has the same weights (CORE-1)
  Goal: `store_replayed_memories` treats a memory within a relative 1e-3 of the stored one as unchanged, so the card is
  neither written nor sent. A `// WHY:` comment says that f32 and rounded f64 are never equal.
  - Tests in `crates/koloda/tests/integration/`, on cards with the memory ts-fsrs stores: moving a deck to a preset with the
    same weights captures no card schedule; deleting a preset for one with the same weights captures none; a grade made
    elsewhere before the move survives on both devices.
  Constraints: a card with no memory yet still gets its replayed one. Different weights still recompute, and the shared
  replay cases in `fsrs-scheduler.json` do not change.
  Done when: the new tests fail on the old code and pass; the `koloda` and `koloda-sync` tests and `bun run check:changed`
  pass.
  Commit: Leave cards alone when a new preset has the same weights (body: `Escapes: 36905ca7`)
  Depends on: none

- [x] 9. Keep card files while a space is still downloading (CORE-3)
  Goal: `sweep_attachments` removes nothing while `sync_state.is_bootstrapping` is set; the next app start after the download
  sweeps. A `// WHY:` comment says that a missing entry may still be on its way.
  - PROTOCOL.md (§Joining, §Lifetime), MEDIA.md §Cleanup, and MEDIA-STORAGE.md say so where they describe the sweep.
  - Tests in `crates/koloda-sync/tests/engine/`: an app restarted while a restored space downloads keeps the only copy of an
    image and fetches none it already had; the same for a restart after Replace.
  Constraints: the check covers the rows and the orphaned files on disk. A file with no sync state sweeps as now.
  The web store has no sync, so it does not change.
  Done when: the new tests fail on the old code and pass; the `koloda` and `koloda-sync` tests, `bun run check:docs`, and
  `bun run check:changed` pass.
  Commit: Keep card files while a space is still downloading (body: `Escapes: a208467e`)
  Depends on: none

- [x] 10. Reschedule no review card to less than a day (SRS-1)
  Goal: a rescheduled interval is at least one day and at most the maximum interval, in `reschedule.rs`.
  - The two cases in `crates/koloda/tests/cases/fsrs-scheduler.json` that pin less than a day expect 1, and the TypeScript side
    in `algorithms-fsrs.test.ts` applies the same minimum.
  - ALGORITHMS.md §Rescheduling and FSRS-OPTIMIZER.md §Ruling name the minimum.
  Constraints: `rescheduling_captures_each_moved_card_once_a_thousand_per_cohort`
  (`crates/koloda/tests/integration/algorithms_sync_integration_tests.rs`) moves its cards only through intervals under a day;
  give it cards that move by days. A reschedule with nothing changed can still move a few cards: a grade also keeps the four
  intervals apart, which memory alone does not hold.
  Done when: the changed cases fail on the old code and pass on both sides; the `koloda` and `srs` tests,
  `bun run check:docs`, and `bun run check:changed` pass.
  Commit: Reschedule no review card to less than a day (body: `Escapes: 58c40711`)
  Depends on: none

## Outcome

All ten findings are fixed.

- A grade is saved only if the card's last review is still the one the lesson loaded, on every host.
  Otherwise the card keeps its newer progress, and the lesson shows the save as failed.
- Grades still waiting when a lesson closes are saved after it, also while the window is hidden.
- On the desktop and web, Back asks before it ends a lesson, and a lesson whose page goes away is closed.
  During the intro, that skips the intro for good.
- A grade counts from the moment it is given, and a clock set back costs none.
- Lesson amounts are whole numbers, and a swipe that the system interrupts grades nothing.
- Moving a deck to a preset with the same weights changes no card and sends none.
- An app that restarts while a space is still downloading keeps its card files.
- A reschedule gives no review card less than a day.
  A card already rescheduled to less keeps that date until its next grade or reschedule.

Checks: `bun run check:changed` passed on the tip before Archive.
At `d681be97`, before the review's fixes, 400 random sync histories passed, and so did the web specs `lesson-controls`,
`lesson-grades`, and `learn-ahead`.
Neither the desktop app nor the phone ran, and no spec presses Back.
Those checks are a handoff in `tasks/DEFERRED.md`.
Two pieces of work are left there too: skipping a card that was graded elsewhere before an open lesson shows it, and
cleaning up card files on a device that left its space in the middle of the download.

Spec: docs/specs/ALGORITHMS.md, docs/specs/LESSON-SESSION.md, docs/specs/MEDIA.md, docs/specs/ONBOARDING.md
Review: blocking 2 (LESSON-SESSION §Persisting Results: waiting saves stopped while the window was hidden; FUNCTIONAL-SPECIFICATIONS §Living document: ONBOARDING did not say that leaving the page skips the intro), nit 1 (item 3 Tests: the save ended before the page went), all fixed; out of scope 3 (MEDIA §Cleanup and LESSON-SESSION §Persisting Results, both in `tasks/DEFERRED.md`; AGENTS §Git: items 1 and 3 to 6 carry no `Escapes:` line)
Change rounds: 1
