# Bulk card reset with confirmation

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/specs/CARDS.md, docs/decisions/CACHE-REFRESH.md, agents/ADD-HOST-COMMAND.md, docs/decisions/HOST-COMMANDS.md, crates/koloda-host/README.md, libs/native-host/README.md, agents/RUST.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, crates/koloda/src/repo/sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, apps/web-e2e/README.md, apps/electron-e2e/README.md, libs/e2e/README.md
Flow: local

## Intent

Resetting a card's progress asks first, and the user can reset a whole selection of cards at once,
on desktop, on the web, and on the phone.
A reset wipes a card's scheduling and deletes its review history, so a misclick today loses data for good,
and only one card resets at a time.

Done when:

- resetting one graded card asks for confirmation first, in the card details view on desktop and web,
  and in the card view on the phone; Cancel leaves the card as it was;
- the cards table's selection bar offers reset beside delete, and the phone's selection offers it beside Delete;
- the selection's reset covers only the selected cards that match the search and filters, as bulk delete does,
  and skips cards that were never graded;
- the confirmation says how many cards it resets;
- after a bulk reset every reset card is New, with no reviews, on this device and, after a sync, on the others;
- `docs/specs/CARDS.md` (§Resetting Progress, §Table View, §Mobile App) says all of the above.

Provenance: the backlog brief `tasks/backlog/card-bulk-reset.md`, read at `main` `46eeda75`.

## Scope

In:

- **Confirmation for a single reset.**
  Desktop and web: `libs/srs-react/src/lib/cards/card-details.tsx` resets at once today (`handleProgressReset`).
  It gains a confirmation like `DeleteCard` (`libs/srs-react/src/lib/cards/delete-card.tsx`).
  Phone: `apps/mobile/src/components/card-view.tsx` resets at once today;
  it gains an `Alert.alert` confirmation like its delete.
  Its comment citing "it does not ask first" changes with it.
- **Bulk reset in the selection.**
  Desktop and web: `libs/srs-react/src/lib/cards/cards-table-selection-controls.tsx` holds only delete today.
  Phone: `apps/mobile/src/components/deck-cards.tsx` holds only Delete in its selection.
  Both gain a reset with a confirmation that names the number of graded cards it resets.
  The count comes from the selected rows' state, already loaded in the list.
- **A bulk reset write on both hosts.**
  - New `ResetCardsProgressData = { ids }` in `libs/srs/src/lib/cards.ts`,
    mirrored in `crates/koloda/src/domain/cards.rs`.
  - Rust: `reset_cards_progress` in `crates/koloda/src/repo/cards.rs`, beside `reset_card_progress`.
    Each card writes `cards.reset` and blank `cards.scheduling` at one stamp, as a single reset does
    (PROTOCOL.md §Reset progress), so a card's pair never splits across cohorts.
    No wire or schema change.
  - Host command `reset_cards_progress` in `crates/koloda-host/src/commands.rs` (`sync: true`, `Renderer`),
    with regenerated TS types in `libs/native-host`.
  - Web: `resetCardsProgress` in `libs/db-sqlite/src/lib/cards.ts`.
  - `resetCardsProgressMutation` in the queries contract (`libs/core-react/src/lib/queries.ts`)
    and in each host's queries: `apps/electron-react`, `apps/web`, `apps/mobile/src/host/queries.ts`.
  - Cache refresh `["cards", "reviews"]`, as the single reset uses.
- **Tests**: repo tests on both hosts, shared rule cases if the hosts must agree on skipping, component tests for
  the confirmations, and the e2e reset test in `apps/web-e2e` and `apps/electron-e2e` (`card-edit.spec.ts`),
  which clicks "Reset progress" and must now confirm.
- **Docs**: `docs/specs/CARDS.md`; the device checks in `apps/mobile/README.md` (§Device checks) for the card view's
  reset and the selection; PROTOCOL.md §Cohorts if bulk reset gets its own cohort size.

Out:

- Undo of a reset (question 1).
- Resetting from the stack view, which has no selection (`docs/specs/CARDS.md` §Stack View).
- Showing reset time: `wall_ms` stays display data the product does not store (PROTOCOL.md §Reset progress).
- Any assistant tool that resets cards.
- Setting due dates by hand, which is the backlog item `card-set-due-date`.

## Open questions

- [x] 1. A confirmation dialog, or an undo toast instead? — a confirmation dialog, as delete uses.
  Undo would have to restore deleted reviews, and the reset may already be pushed.
- [x] 2. Does a large selection reset in one local transaction, and how large is each sync cohort? — one
  transaction, one cohort per 1,000 cards, as bulk delete does (`DELETE_COHORT_CARDS`).
  Each card writes two envelopes, so a cohort holds 2,000: under the 5,000 a push takes (PROTOCOL.md §Cohorts),
  and within the engine's 2,000-envelope batch.
  A card's two envelopes always sit in the same cohort, at one stamp.
  The human left the choice to the agent.
- [x] 3. What does the bulk reset do with an id that is missing or never graded when it runs? — it skips both
  without an error, so the rest still resets.
  A selection can go stale: another device may delete or reset a card before the user confirms.
  The single reset keeps its `not-found.cards.reset.card` error.
- [x] 4. With selected cards but none of them graded, is the reset shown disabled or hidden? — shown and disabled.
- [x] 5. Does a bulk reset clear the selection, as a bulk delete does? — yes; the reset cards stay in the list as New.

## Plan

- [x] 1. Add a bulk card reset to the Rust repo and the host commands
  Goal: Add `reset_cards_progress(db, ResetCardsProgressData { ids })` to `crates/koloda/src/repo/cards.rs`,
  beside `reset_card_progress`, with the data type in `crates/koloda/src/domain/cards.rs` (`ts` derive, as
  `DeleteCardsData` has) and its TS twin `ResetCardsProgressData = { ids: Card["id"][] }` in
  `libs/srs/src/lib/cards.ts`, exported from `libs/srs/src/index.ts`.
  It resets every listed card that exists and is not New, and skips the rest without an error (question 3).
  It runs in one transaction and opens one `Capture` per 1,000 cards, as `delete_cards` does (question 2).
  For each card it forgets the card's review origins, deletes its reviews, wipes the same scheduling columns as
  `reset_card_progress`, and writes `cards.reset` and blank `cards.scheduling` in that card's cohort.
  Move the per-card writes into one helper that both reset functions call, so the two cannot drift.
  Add `reset_cards_progress(ResetCardsProgressData) -> (), sync: true, Renderer` to `host_commands!` in
  `crates/koloda-host/src/commands.rs`, and run `bun run gen:host-types`.
  Add a `WHY:` for the cohort size beside the constant, and extend PROTOCOL.md §Cohorts and
  `crates/koloda/src/repo/sync/README.md` where they name `delete_cards` as the chunked write path.
  Constraints: no schema or wire change. `crates/koloda`, `crates/koloda-host`, `libs/native-host` generated types,
  `libs/srs` types, and the two docs only; no host wiring and no UI.
  Done when: tests in `crates/koloda/tests/integration/cards_integration_tests.rs` show a selection of graded,
  New, and missing ids resets only the graded ones and removes their reviews; a test in
  `cards_sync_integration_tests.rs`, shaped like `deleting_many_cards_writes_a_cohort_per_thousand_in_one_transaction`,
  shows 2,500 cards make three cohorts in one transaction with each card's reset and scheduling at one stamp;
  `bun run check:host-types` and `nx run koloda:test` pass.
  Commit: Add a bulk card reset to the Rust repo and host commands
  Depends on: none

- [x] 2. Add the bulk reset write on the web and to every host's queries
  Goal: Add `resetCardsProgress(db, { ids })` to `libs/db-sqlite/src/lib/cards.ts`, exported from its index, with
  the same rules as item 1: one transaction, graded cards only, missing and New ids skipped, the same wiped columns
  as `resetCardProgress`, which shares its update with it.
  Add `resetCardsProgressMutation` to `Queries` in `libs/core-react/src/lib/queries.ts`, and wire it in
  `apps/electron-react/src/app/queries.ts` (`invoke("reset_cards_progress", data)`),
  `apps/web/src/app/queries.ts` (the db-sqlite function), and `apps/mobile/src/host/queries.ts`
  (`command(facade, "reset_cards_progress", data)`), with the entry in its `MobileQueries` pick, which the object
  literal must match.
  Constraints: no UI. Follow `docs/decisions/CACHE-REFRESH.md`: callers refresh `["cards", "reviews"]`.
  Done when: `libs/db-sqlite/src/lib/cards.integration.test.ts` covers the same cases as item 1's repo tests;
  `bun run typecheck` and `bun run test:libs` pass.
  Commit: Add the bulk card reset on the web and to host queries
  Depends on: 1

- [x] 3. Ask before resetting a card
  Goal: Resetting one card asks first, on every host.
  Desktop and web: in `libs/srs-react/src/lib/cards/card-details.tsx`, "Reset progress" opens a confirmation, built
  like `DeleteCard` (`delete-card.tsx`); confirming resets, Cancel closes it, and a failed reset shows its error.
  Phone: in `apps/mobile/src/components/card-view.tsx`, "Reset progress" opens an `Alert.alert` like its delete;
  update the `INVARIANT:` comment that says it does not ask first.
  Spec: `docs/specs/CARDS.md` §Resetting Progress says reset asks for confirmation, and §Mobile App's card view line
  says it asks first. Run `bun run gen:help`.
  Update the e2e test "resets card progress and verifies card returns to New state" in
  `apps/web-e2e/src/card-edit.spec.ts` and `apps/electron-e2e/src/card-edit.spec.ts` to confirm.
  Update the card view's reset device check in `apps/mobile/README.md` (§Device checks).
  Extract and compile messages for all three apps (`agents/I18N.md`).
  Constraints: single-card reset only; no selection changes.
  Done when: `card-details.test.tsx` shows Cancel keeps the card and confirming calls the reset;
  `card-view.test.tsx` shows the same through the alert; `bun run check:i18n` and `bun run check:docs` pass.
  Commit: Ask before resetting a card's progress
  Depends on: none

- [x] 4. Reset a selection of cards on desktop and web
  Goal: The cards table's selection bar (`libs/srs-react/src/lib/cards/cards-table-selection-controls.tsx`) gains a
  reset beside delete.
  It takes the selected cards that match the search and filters (`cards-table.tsx` builds `selectedIds` from
  `getFilteredSelectedRowModel`; pass the cards, not only the ids), and resets only those that are not New.
  It is disabled when none of them is graded (question 4).
  It opens a confirmation, built like the delete one, that says how many cards it resets.
  Confirming calls `resetCardsProgressMutation` with the graded ids, refreshes `["cards", "reviews"]`, closes, and
  clears the selection (question 5); a failed reset shows its error in the popover.
  Spec: `docs/specs/CARDS.md` §Resetting Progress says a selection can be reset, covering only the selected graded
  cards that match the search and filters, and §Table View lists bulk reset beside bulk delete.
  Run `bun run gen:help`. Extract and compile messages.
  Constraints: desktop and web only; the shared component in `libs/srs-react`. Classnames follow `agents/CSS.md`.
  Done when: `cards-table.test.tsx` shows the count of graded cards in the confirmation, the disabled reset with
  only New cards selected, a hidden selected card left out, and the selection cleared after a reset;
  `bun run check:i18n` and `bun run check:docs` pass.
  Commit: Reset a selection of cards in the cards table
  Depends on: 2, 3

- [x] 5. Reset a selection of cards on the phone
  Goal: The selection in `apps/mobile/src/components/deck-cards.tsx` gains "Reset progress" beside Delete.
  It covers the graded cards among `selectedShown`, is disabled when there are none, and asks first through
  `Alert.alert` with the count it resets.
  Confirming calls `resetCardsProgressMutation`, refreshes `["cards", "reviews"]`, and ends the selection;
  a failed reset shows its error as a failed delete does.
  Spec: `docs/specs/CARDS.md` §Mobile App says the selection's reset follows §Resetting Progress.
  Run `bun run gen:help`.
  Add the selection's reset to the selection device check in `apps/mobile/README.md` (§Device checks), with a sync
  to desktop. Extract and compile messages.
  Constraints: `apps/mobile` and the spec only. No native build change: `dispatch` does not change.
  Done when: `deck-cards.test.tsx` stubs `resetCardsProgress` in `fake-facade.ts` and shows the count, the disabled
  reset, the confirmed call with the graded ids only, and the ended selection;
  `nx run @koloda/mobile:bundle`, `bun run check:i18n`, and `bun run check:docs` pass.
  Commit: Reset a selection of cards on the phone
  Depends on: 2, 3

## Outcome

Shipped all five Plan items.
Resetting one card asks first, in card details on desktop and web and in the phone's card view.
The cards table's selection bar and the phone's selection reset the graded cards among the selected ones that match
the search and filters, after a confirmation with their count; with none graded the reset is disabled, and a reset
clears the selection.
`reset_cards_progress` (Rust, host command) and `resetCardsProgress` (web) reset in one transaction and skip missing
and New cards; on desktop and the phone each 1,000 cards are one sync cohort, with each card's `cards.reset` and blank
`cards.scheduling` at one stamp.
No schema or wire change.

Beyond the Plan, a fix commit keeps focus in card details after a reset: the reset unmounted the button and its
confirmation together, react-aria left focus on the body, and Escape no longer closed the edit dialog.
The web e2e spec `card-edit.spec.ts` caught it and passed after the fix; the desktop e2e spec has not run.
The human checked the desktop and web paths by hand.
The first landing failed CI's `ts` job: the assistant chat test builds a full `Queries` and lacked the new mutation,
which a stale local `tsc -b` build had not caught; a fix commit added its stub.
The phone's device checks for the card view's reset and the selection have not run; `tasks/DEFERRED.md` records them.

Spec: docs/specs/CARDS.md
Review: not run — self-review only, no findings
Change rounds: 0
