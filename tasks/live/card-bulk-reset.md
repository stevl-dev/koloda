# Bulk card reset with confirmation

Status: draft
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

- [ ] 1. A confirmation dialog, or an undo toast instead? — open.
  The brief leans to a dialog: undo would have to restore deleted reviews, and the reset may already be pushed.
  Proposed: a dialog, as delete uses.
- [ ] 2. Does a large selection reset in one local transaction, and how large is each sync cohort? — open.
  Each card writes two envelopes; a cohort may hold at most 5,000 (PROTOCOL.md §Cohorts), and the engine sends
  2,000 per batch.
  Bulk delete keeps one transaction and records one cohort per 1,000 cards (`DELETE_COHORT_CARDS`).
  Proposed: the same shape, 1,000 cards (2,000 envelopes) per cohort, so a cohort still fits one engine batch.
- [ ] 3. What does the bulk reset do with an id that is missing or never graded when it runs? — open.
  The single reset fails with `not-found.cards.reset.card` on a missing card.
  A selection can go stale: another device may delete or reset a card before the user confirms.
  Proposed: skip both silently, so the rest still resets.
- [ ] 4. With selected cards but none of them graded, is the reset shown disabled or hidden? — open.
  Delete is unavailable with no selected card (`docs/specs/CARDS.md` §Deleting Cards).
  Proposed: shown and disabled, so the action stays where the user expects it.
- [ ] 5. Does a bulk reset clear the selection, as a bulk delete does? — open.
  Proposed: yes; the reset cards stay in the list as New.

## Plan

Not written yet; it follows the answers to the open questions.

## Outcome

