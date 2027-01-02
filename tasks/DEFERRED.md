# Deferred Work

Work that finished tasks left undone on purpose.
Each entry is a skipped or needs-decision finding, an open question, or a handoff.
It names the archived task file or the commit it came from, its evidence, and why it was deferred.

This is not the backlog.
Work the human intends to do is in `tasks/BACKLOG.md`, and an item is in one of the two files, never both.
Nothing here is promised or ranked.
Checks of the running apps that wait for the human are in `tasks/CHECKS.md`, not here.
An entry leaves when a change resolves it, when it moves to the backlog, or when it is dropped with a reason.

Entries are grouped under one heading per package directory.
`agents/TASKS.md` (§Deferred work) holds the rules for the entry shape and for adding, reading, and removing entries.

## apps/electron

- Risk, Should-fix: the app has no icon on any platform.
  Evidence: at `2dadcb9b`, `apps/electron/electron-builder.yml` names `build/icon.icns`, `build/icon.ico`, and
  `build/icons`, and `apps/electron/build/` does not exist, so electron-builder uses Electron's icon with a warning.
  The only Koloda artwork is the wordmark in `libs/ui/src/lib/ui/koloda-logo.tsx`.
  Kind: skipped
  Source: `tasks/archive/desktop-app-fixes.md`, finding FOUND-1
  Deferred because: the human deferred it; there is no icon artwork yet.

## apps/electron-e2e

- Risk, Later: no e2e case inserts or plays a card video.
  Evidence: at `4a9cf3282`, `apps/electron-e2e/src/card-audio.spec.ts` drives a WAV file only. Video takes the same
  insert path and the same player code (`libs/srs-react/src/lib/lessons/use-attachment-images.ts`).
  Kind: skipped
  Source: `tasks/archive/i18n-ci-e2e-fixes.md`, finding GCE-8
  Deferred because: it needs an encoded video file in the repository, while the test can write a WAV itself.

## apps/mobile

- Handoff: give the phone the deck tree, moving a deck, and the Cards tab's choice of this deck or its subdecks.
  Evidence: at `24941ef7`, the phone lists decks flat (`apps/mobile/src/components/decks-list.tsx`), as
  `docs/specs/LESSONS.md` (§Mobile App) says for lessons; `docs/specs/DECKS.md` (§Mobile App) says so since
  `decks-audit-fixes`. `docs/specs/CARDS.md` (§Mobile App) says a deck opens its own cards only.
  Kind: handoff
  Source: `tasks/archive/nested-decks.md`, question 9
  Deferred because: the human kept the phone out of this task.

- Handoff: offer the phone the intro lesson, the grade hints, and the Lessons tab's next due time.
  Evidence: at `0f9d1241`, `docs/specs/ONBOARDING.md` (§Mobile App) says the phone has no onboarding, and
  `docs/specs/LESSONS.md` (§Mobile App) says the Lessons tab does not say when the next card comes due.
  Kind: handoff
  Source: `tasks/archive/onboarding.md`, question 5
  Deferred because: the human kept mobile onboarding out of this task.

- Handoff: fix the screen layouts that break on an iPhone in the release build.
  Evidence: on 13 Dec 2026, on an iPhone 12 (iOS 26.7.2) with the release build at `98ae6d8c`, nearly every screen's
  layout was broken, so no card could be added and no lesson run; not diagnosed.
  Not diagnosed either, and perhaps unrelated: on 12 Dec 2026, on an iPhone 16 Pro simulator (iOS 27.2, debug build),
  CoreGraphics logged "passed an invalid numeric value (NaN, or not-a-number) to CoreGraphics API" several times while
  a deck was added and a lesson ran, though nothing looked wrong.
  Kind: handoff
  Source: `tasks/archive/ios-port.md`, question 5
  Deferred because: the human fixes the layouts later and wanted the build proven first.

- Handoff: give the Settings list's rows icons, as the More list's rows have.
  Evidence: at `6a8b6bc4`, `apps/mobile/src/components/settings-list.tsx` draws Interface, Learning, AI, and Sync as
  text alone, and desktop has no icons for these sections in `libs/ui/src/lib/icons/` to bring over.
  The More list's rows show desktop's Presets and Templates icons, which `bun run gen:tab-icons` writes as native
  images (`tools/generate-tab-icons.ts`).
  Kind: handoff
  Source: `tasks/archive/ios-port.md`
  Deferred because: the icons have to be drawn first, and desktop's settings would want them too.

- Improvement, Later: on the phone, a formula loses some spacing beside a colored operator, such as a cloze deletion.
  Evidence: at `9c2a006bc`, seen on the Android emulator with `ratex-react-native` 0.1.16; KaTeX keeps the spacing.
  Kind: skipped
  Source: `tasks/archive/card-math.md`
  Deferred because: the formula reads the same, and the fix belongs in RaTeX.

- Handoff: show the box of a task once on the phone when the list has blank lines between its items.
  Evidence: at `850ae17c7`, `- [x] one` in such a list shows as `☑ [x] one`.
  There `marked` puts its `checkbox` token inside the item's paragraph, and `renderInline`
  (`apps/mobile/src/cards/card-markdown.tsx:214`) has no case for it, so its source shows.
  Kind: handoff
  Source: `tasks/archive/mobile-inline-tags.md`
  Deferred because: it is older than the task, whose review found it.

- Handoff: show the layout name of a card on the phone's card view.
  Evidence: at `5524afef`, `apps/mobile/src/components/card-view.tsx` names no layout, while the phone's list
  (`apps/mobile/src/components/deck-cards.tsx:311`) and desktop's card details
  (`libs/srs-react/src/lib/cards/card-details.tsx:117`) do.
  `docs/specs/CARDS.md` (§Mobile App) states the difference.
  Kind: handoff
  Source: `tasks/archive/specs-platform-shape.md`, question 2
  Deferred because: the human kept app changes out of this task, which only reshaped specs.

- Handoff: let a type field on the phone take an answer of several lines.
  Evidence: at `5524afef`, the input in `apps/mobile/src/lesson/typed-answer.tsx:65` holds one line, and its return
  key submits; desktop has a text area (`libs/srs-react/src/lib/lessons/lesson-card-field-text.tsx:49`).
  So when spaces inside the answer count, a value with a line break is never matched on the phone, as
  `docs/specs/LESSON-SESSION.md` (§Mobile App) says.
  Kind: handoff
  Source: `tasks/archive/specs-platform-shape.md`, question 3
  Deferred because: the human kept app changes out of this task, which only reshaped specs.

- Handoff: make the phone's AI profile form and its spec agree on where the error of a rejected field shows.
  Evidence: at `833dde06b`, `docs/specs/AI-PROVIDERS.md` (§Mobile App) says that it shows under the field, while
  `apps/mobile/src/components/ai-profile-fields.tsx:106` shows the errors of the title, the base URL, and the key
  together, under the group of these fields.
  Kind: handoff
  Source: `tasks/archive/specs-platform-shape-rest.md`
  Deferred because: it is older than the task, whose review found it, and the task changed no app.

- Handoff: keep the field being edited above the keyboard in the phone's Learning, Assistant, and Sync settings.
  Evidence: at `f605c617c`, `apps/mobile/src/components/settings-learning.tsx:125`,
  `apps/mobile/src/components/settings-assistant.tsx:104`, and `apps/mobile/src/app/(tabs)/settings/sync.tsx:7` scroll
  their fields in a plain `ScrollView`, while the pushed forms pad themselves with `KeyboardAvoidingView`.
  Read from the code, and not seen on a device.
  Android's tab bar hides while the keyboard is open, so slightly more of these screens is under it.
  Kind: handoff
  Source: `tasks/archive/android-parts.md`
  Deferred because: it is older than the task, whose review found it.

- Handoff: keep the chat's input above Android's gesture bar while the keyboard is closed.
  Evidence: at `f605c617c`, seen on the emulator (API 36): the input is partly under the bar.
  `apps/mobile/src/components/assistant-chat.tsx` adds no bottom inset to the input's row.
  Kind: handoff
  Source: `tasks/archive/android-parts.md`
  Deferred because: it is older than the task, and `android-assistant` changes that screen.

## crates/koloda

- Handoff: give an entry synced in before a template's new layout the card of that layout.
  Evidence: at `03d35f5e`, `crates/koloda/src/repo/templates.rs:309` and `libs/db-sqlite/src/lib/templates.ts:120`
  create a new layout's cards only for the entries the saving replica holds when it saves;
  `docs/specs/TEMPLATES.md:112` states the gap.
  Kind: handoff
  Source: `tasks/archive/card-variants.md`
  Deferred because: a card's derived id now lets several devices make the same card, but when a device should make a
  missing one is not designed, and a card whose id is not derived would be made twice (the entry below).

- Risk, Later: an entry can still get two cards of one layout or cloze number, if the first card's id is not derived.
  Evidence: at `e8e6028e9`, a card made before migration V31 and one that Add reminted (`mint` in
  `crates/koloda/src/repo/sync/join.rs:493`) have a UUIDv7, while `card_id` in
  `crates/koloda/src/repo/entries.rs:230` derives a new card's id.
  A device that edits the entry before such a card arrives makes a second card with a schedule of its own, which a
  two-device sync test showed, and nothing merges two cards that a space already holds.
  Kind: needs-decision
  Source: `tasks/archive/templates-entries-fixes.md`, finding KOL-3
  Deferred because: deriving the ids in Add changes sync, and a repair has to decide which card's progress to keep.

- Improvement, Later: releasing held writes looks through all later outbox rows for every pending one.
  Evidence: at `3b921c92`, `requeue` in `crates/koloda/src/repo/sync/outbox.rs:609` finds the last row of each commit
  that way, so its cost grows with the square of the unsent rows. Not measured.
  Kind: skipped
  Source: `tasks/archive/sync-data-loss-fixes.md`, finding REPO-19
  Deferred because: it matters only with thousands of unsent rows, and it loses no data.

- Handoff: clean up unused card files again on a device that left its space while still downloading it.
  Evidence: at `f9e9a09c`, `sweep_attachments` in `crates/koloda/src/repo/attachments.rs:169` removes nothing while
  `sync_state.is_bootstrapping` is set, and `detach` in `crates/koloda/src/repo/sync/mod.rs:366` leaves it set.
  Such a device keeps every unused file until it joins a space again and finishes that download, though
  `docs/specs/MEDIA.md` (§Cleanup) holds the cleanup back only while a download is under way.
  Read from the code, not reproduced.
  Kind: handoff
  Source: `tasks/archive/lost-progress-fixes.md`, item 9
  Deferred because: it costs only disk space, and a device that joins the same space again uses the files.

- Risk, Later: an app that is killed while it removes an AI profile leaves that profile's secrets on the device.
  Evidence: at `d5a8fdc4b`, `remove_ai_profile` in `crates/koloda/src/repo/ai.rs:381-383` drops the profile from the
  settings first and deletes its API key and header values second, on every host.
  The order is deliberate, as the comment above it says. Read from the code, not reproduced.
  Kind: skipped
  Source: `tasks/archive/phone-host-leftover-fixes.md`, finding HOST-3
  Deferred because: listing the vault's keys at every start would cover it on the phone, but a mistake there would
  delete a key or a sync token in use.

## crates/koloda-server

- Handoff: make the header-deadline tests in `listen_tests` pass on macOS.
  Evidence: at `505ed2b9`, `a_connection_that_sends_nothing_closes_at_the_header_deadline`
  (`crates/koloda-server/tests/server/listen_tests.rs:51`, "closed at the deadline: Elapsed(())") and
  `a_header_sent_in_pieces_still_meets_the_deadline` (line 67) failed one or both at random in three reruns on macOS;
  both pass in CI on Linux.
  Kind: handoff
  Source: `tasks/archive/ios-port.md`
  Deferred because: the iOS port does not touch `koloda-server`, and the human treats the failures as known.

## crates/koloda-sync

- Handoff: send the deletes made since a backup when the restored space is full.
  Evidence: reproduced at `e698f5c5`. A device deletes a card, the operator restores a backup from before that, and the
  space is over its quota. `top_up` in `crates/koloda-sync/src/push.rs:34` then adds no heal batch, so the delete waits
  until the space has room, whether the old server had confirmed it or its reply was lost.
  `docs/specs/SYNC.md` (§When Sync Stops) says that deletions still upload to a full space, which frees room.
  Kind: handoff
  Source: `tasks/archive/sync-stuck-fixes.md`, item 3
  Deferred because: it loses nothing, and the deletes go out once the operator raises the quota.

## libs/ai

- Handoff: let an Anthropic profile sign in with the user's Claude subscription, alongside the Console API key.
  Evidence: at `4c1ebffb`, `libs/ai/src/lib/providers/anthropic.ts` takes only an API key, and
  `tasks/archive/anthropic-provider.md` (§Scope, Out) leaves subscription sign-in out.
  Checked on 2026-12-08: Anthropic's Agent SDK overview says "Unless previously approved, Anthropic does not allow
  third party developers to offer claude.ai login or rate limits for their products, including agents built on the
  Claude Agent SDK", and the Claude Code legal and compliance page tells Agent SDK developers to use API keys.
  OpenCode 2.2.3 ships a subscription route that runs the user's own `claude` program through the Agent SDK,
  but no approval from Anthropic was found for it.
  Kind: handoff
  Source: `tasks/archive/anthropic-provider.md`
  Deferred because: Anthropic's terms forbid it until Anthropic approves it for Koloda in writing.

- Improvement, Later: two fields with one title get the same proposed text, even when the model sent each by its id.
  Evidence: at `05b4ade6`, `shapeProposedCardFields` in `libs/ai/src/lib/assistant-tools.ts:1178` stores the text by
  title.
  Kind: skipped
  Source: `tasks/archive/assistant-writes-fixes.md`, finding ASST-5
  Deferred because: the user sees the text before adding, and `get_deck_cards` gives cards by title too, so the model
  cannot tell such fields apart anyway.

## libs/app-react

- Handoff: add a permanent entry for replaying the intro lesson.
  Evidence: at `0f9d1241`, `docs/specs/ONBOARDING.md` (§Offering the Intro) says there is no way to replay it once
  skipped or completed.
  Kind: handoff
  Source: `tasks/archive/onboarding.md`, question 3
  Deferred because: the human chose not to ship a replay entry yet.

## libs/assistant-react

- Handoff: refresh the deck list when a conversation is deleted while its run is creating a deck.
  Evidence: reproduced at `05b4ade6` with a throwaway test.
  `libs/assistant-react/src/lib/persistence/conversation-write-adapter.ts:145` stops the run and then removes the
  conversation, and `libs/assistant/src/lib/conversation-runtime.ts:100` reports no end for a stopped run that the store
  no longer holds.
  So `notifyUnfinishedAddDeck` does not run, and the new deck can be missing from the list for up to a minute.
  Kind: handoff
  Source: `tasks/archive/assistant-writes-fixes.md`
  Deferred because: it is older than the task, takes a delete while a deck is being written, and loses nothing.

## libs/db-sqlite

- Improvement, Later: web keeps a second implementation of every repo, and audit after audit finds a host-only defect.
  Evidence: at `99e4fdf2`, `libs/db-sqlite` has 1,718 source lines and 3,464 test lines.
  Host-difference findings appear in 12 audits.
  The web-only defects include templates T5, cards C11, and host-desync HD1.
  26 of the 80 commits that touch `libs/db-sqlite/src` also touch the Rust side.
  Kind: skipped
  Source: `tasks/archive/host-persistence-architecture.md`, finding F3
  Deferred because: shared `.sql` files fit no read both hosts run (§Rejected designs of
  `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md`), and a WASM `koloda` for web needs a new decision.
  Rule disagreements are covered by the shared rule cases.

## libs/native-host

- Handoff: keep `@koloda/native-host:test` from timing out on a busy machine.
  Evidence: at `f605c617c`, `libs/native-host/src/lib/base64.test.ts:7` passed its limit of 5 seconds once, in a run of
  nine suites at a time, and then took about a second in 3 runs on its own.
  `libs/native-host/vitest.config.mjs` allows 30 seconds in CI.
  At `e62a3d71f`, the suite had failed once inside `bun run check:changed`, perhaps for the same reason; that output was
  not kept.
  Kind: handoff
  Source: `tasks/archive/deck-description.md`
  Deferred because: `tasks/archive/android-parts.md`, which found the cause, does not touch the package.

## libs/srs

- Handoff: leave the days after today out of the longest streak.
  Evidence: at `79b589ba`, `getStreaks` (`libs/srs/src/lib/statistics-views.ts:270`) walks every date for the longest
  streak, while the current one ends today. With reviews on four days in a row, the last of them tomorrow, the longest
  is 4 and the current one 3. Such a review syncs from a device whose clock runs ahead.
  Kind: handoff
  Source: `tasks/archive/statistics-onboarding-fixes.md`
  Deferred because: the review found it; it is older than the task, and STAT-3 covered the retention figures only.

- Handoff: keep the present moment inside its learning day when the hour that the clock skips ends at midnight.
  Evidence: at `79b589ba`, `getLearningDayRangeAt` (`libs/srs/src/lib/reviews.ts:70`) moves a skipped start forward, so
  23:30 on 27 March 2027 in `America/Nuuk` becomes 00:30 on the next date. From 00:00 to 00:30 today's window is then
  00:30 to 23:30, and today's totals and daily limits miss that half hour.
  Of all time zones over two years, with starts 30 minutes apart, only `America/Nuuk` and `America/Scoresbysund` showed
  it, each with a start of 23:30. By reading, `crates/koloda/src/domain/learning_day.rs` does the same.
  Kind: handoff
  Source: `tasks/archive/statistics-onboarding-fixes.md`
  Deferred because: it is older than the task, and takes a start between 23:01 and 23:59 in Greenland on one day a year.

- Improvement, Later: a cloze deletion cannot go around a whole code block, table, table row, or link address.
  Evidence: at `57b166844`, `getClozeMarkdown` (`libs/srs/src/lib/cloze.ts:105`) puts a mark before the characters that
  start the block, so markdown no longer reads one: a code block shows as inline code, a table as its source, and the
  cells of a row move over by one. A mark in a link's address becomes part of it.
  `docs/specs/LESSON-SESSION.md` (§Field Operations) says that this is not supported.
  Kind: skipped
  Source: `tasks/archive/cloze-cards.md`
  Deferred because: a deletion inside the block or around the link's text works, and marking a whole block takes more
  than marks in the text.

- Improvement, Later: a highlighted cloze deletion that parts `\sum` or `\lim` from its limits draws them beside it.
  Evidence: at `76314a854`, `colorDeletion` (`libs/srs/src/lib/math.ts:124`) puts the deletion in a TeX group of its
  own, and a sign in a group takes its limits as an index. The entry's other cards show them over and under it.
  A deletion that starts or ends inside a command's name, or that takes in `\over` or `\choose` but not both its sides,
  changes the formula for the same reason.
  Kind: skipped
  Source: `tasks/archive/card-math.md`
  Deferred because: the limits read the same, and nobody is expected to write the other two.

## libs/srs-react

- Product decision, Later: the template editors offer "Type" for a markdown field, which then acts as reveal.
  Evidence: at `50bf9a57`, every layout row offers all three operations whatever the field's type
  (`libs/srs-react/src/lib/templates/template-layout.tsx`, `apps/mobile/src/components/template-editor.tsx`), so a user
  who turns a typed field into markdown loses the typing box in lessons with no word why.
  Kind: skipped
  Source: `tasks/archive/templates-entries-fixes.md`, finding TPL-7
  Deferred because: the human deferred it. The idea is a short note under the row, on every host; refusing the choice
  would change the shared rule cases and reject stored templates.

- Handoff: skip a card that was graded or reset elsewhere before an open lesson shows it.
  Evidence: at `f9e9a09c`, a lesson grades the cards it loaded at Start
  (`libs/srs-react/src/lib/lessons/use-lesson-session-core.ts`), so the user can grade such a card for nothing: the save
  is refused and shows as failed. The same happens to a card whose grade from the lesson before was still waiting to be
  saved at Start.
  Kind: handoff
  Source: `tasks/archive/lost-progress-fixes.md`, question 2
  Deferred because: the refused save already keeps the newer progress, and skipping the card needs a new query on all
  three hosts.

- Handoff: inflect the unit in the Russian line that says when the next card comes due.
  Evidence: at `79b589ba`, `libs/srs-react/src/lib/lessons/lessons.tsx:54` formats the distance without its preposition,
  so Russian reads «Следующая карточка через 1 минута.» `lesson-completion.tsx`, in the same folder, holds the fix:
  `addSuffix`, with the preposition out of the catalogs.
  Kind: handoff
  Source: `tasks/archive/statistics-onboarding-fixes.md`
  Deferred because: the review found it; it is older than the task and outside its scope.

## tools

- Handoff: give the test that asks Nx for the affected projects more time than the local limit of 5 s.
  Evidence: at `05bbf34ae`, "finds every project that tests against the core crate" (`tools/check-affected.test.ts:90`)
  took 2.2 to 3.4 s alone, and timed out at 6.4 s beside five other checks.
  `tools/vitest.config.mjs:12` allows 5 s, and 30 s on CI.
  Kind: handoff
  Source: `tasks/archive/agent-docs-safe-cuts.md`
  Deferred because: the task did not touch this test, and `check:changed` runs its steps one at a time.

## Repository

- Handoff: tell the user why a save of changed weights can take a while on a large collection.
  Evidence: at `9833cbd1`, `update_algorithm` (`crates/koloda/src/repo/algorithms.rs`) replays every review of the
  preset's cards inside the save; the desktop editor (`libs/srs-react/src/lib/algorithms/algorithm.tsx`) and the
  phone's (`apps/mobile/src/components/preset-editor.tsx`) only stay submitting until it ends.
  At `ca6916bf`, `algorithm-switch-memory` added the same replay to a deck save that changes the preset and to a
  preset delete with a successor (`update_deck`, `delete_algorithm`).
  Kind: handoff
  Source: `tasks/archive/algorithms-audit-fixes.md`, question 3
  Deferred because: the human accepted the cost, as apply has it, and left telling the user for later.

- Handoff: check the first runs of the nightly job `sync-histories` on GitHub.
  Evidence: at `ad460bb7`, the job's scripts ran only on a developer machine. Start the Nightly workflow by hand once:
  the job's summary names the seeds and says "started by hand". On a later night with no change to sync code, and not a
  Sunday, it says that it skipped, and since which commit.
  Kind: handoff
  Source: `tasks/archive/sync-random-histories.md`, item 6
  Deferred because: the task branch stays off GitHub until it lands.

- Handoff: read the CI wait and the time of the `rust` job from the first task branches after `faster-ci` landed.
  Evidence: at `1ceb9797`, run 52089022281 took 161 s from push to `checks`; at `3a21d191`, run 52087353784 took 206 s
  on slower runners. The goal is under 180 s with warm caches, and the median before was 6.8 minutes.
  On a branch that changes only TypeScript, `cargo test` now compiles both addons' tests, about 20 s by estimate.
  Nx's cache used to skip them in 2.4 s (run 51094216786).
  Kind: handoff
  Source: `tasks/archive/faster-ci.md`, question 6
  Deferred because: the human wants these numbers from real runs, which read the caches of `main`.

- Handoff: check the first nightly run after `faster-ci` landed.
  Evidence: at `1ceb9797`, the changed `.github/workflows/nightly.yml` had not run.
  Its `rust` job should restore the Cargo and `ubrn-` caches of `main`.
  It should compile `libsqlite3-sys` again, since it does not set the `LIBSQLITE3_FLAGS` of `ci.yml`.
  `sync-histories` should restore the same Cargo cache and pass without Bun.
  Kind: handoff
  Source: `tasks/archive/faster-ci.md`, question 6
  Deferred because: the human wants it read from a scheduled run, not from one started on the branch.

- Improvement, Later: no lint rule finds a user-visible string that is outside the message catalogs.
  Evidence: at `4a9cf3282`, `.oxlintrc.json` has no Lingui rule, and `check:i18n` sees only text that goes through
  Lingui.
  Kind: skipped
  Source: `tasks/archive/i18n-ci-e2e-fixes.md`, finding I18N-4
  Deferred because: the audit left it as a separate decision.

- Improvement, Later: the names of missing profile fields are joined with a comma in code, not by `Intl.ListFormat`.
  Evidence: at `4a9cf3282`, `libs/ai-react/src/lib/ai-chat-missing-secrets.tsx:13` and
  `apps/mobile/src/components/assistant-chat.tsx:205`.
  Kind: skipped
  Source: `tasks/archive/i18n-ci-e2e-fixes.md`, finding I18N-5
  Deferred because: a comma is right in both languages, and nobody has checked that the phone's engine has it.

- Risk, Later: twelve fixed sleeps in the e2e suites stand in for save timers.
  Evidence: at `4a9cf3282`, six `waitForTimeout` calls each in `apps/web-e2e/src` and `apps/electron-e2e/src`, in
  `assistant-conversations.spec.ts`, `assistant-cards.spec.ts`, and `assistant-chat.spec.ts`.
  Ten wait 1.5 s for a save that comes at most 1 s after a change, and two wait 2.5 s for a retry.
  Kind: skipped
  Source: `tasks/archive/i18n-ci-e2e-fixes.md`, finding GCE-10
  Deferred because: the margin is at least 0.5 s, and triage found no record of a failure.
  If one starts to fail at random, the fix is an attribute on the conversation row that says whether its changes are
  saved.
