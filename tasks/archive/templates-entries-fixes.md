# Templates and entries fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/TEMPLATES.md, docs/specs/ENTRIES.md, docs/specs/LESSON-SESSION.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/STORAGE-BUCKETS.md, agents/DECISIONS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/RUST.md, crates/koloda-host/README.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, apps/web-e2e/README.md, apps/electron-e2e/README.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/CSS.md, agents/I18N.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle the open findings about templates, entries, and `crates/koloda` from the audit round of 15-21 Dec 2026.

- The twelve findings (UIL-1, KOL, TPL) come from `tmp/audits/koloda-audit-2026-12-15-combined.md`, area 6.
  UIL-1 was audited at `51e2765a`, the KOL findings at `394369e4`, and the TPL findings at `5137e7bb`.
- Triage read the cited code again at `14b673b1`, where this task branches; all twelve still hold.
  No test has reproduced any of them.
- Line numbers below are at `14b673b1`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- a template save that creates cards shows them at once in deck counts, lessons, and statistics, on every host;
- the desktop, the phone, and the web agree on which field values are blank, so they make the same cards;
- the phone says why Delete is off when it cannot read the decks or the settings, for a template and for a preset;
- a screen reader tells one template row's Delete and drag handle from another's;
- the specs, decisions, and comments about templates and entries match the code.

## Scope

In: every finding below but KOL-3 and TPL-7.
Out:

- the other areas of the audit round;
- which replica creates a missing card (KOL-3 and the `crates/koloda` handoff in `tasks/DEFERRED.md`), per question 2;
- what the editors say or offer for a markdown field set to Type (TPL-7), per question 1.

### Should-fix

- UIL-1. Spec violation, Should-fix: a template save that creates cards leaves deck counts, lessons, and statistics
  stale.
  Decision: fixed by item 1.
  - TEMPLATES.md §Locking: saving a locked template creates the cards its layouts now make.
    CACHE-REFRESH.md (§Ruling): "A local write names the kinds it changes".
  - The save names `["templates"]` only: `libs/srs-react/src/lib/templates/template.tsx:34` and
    `apps/mobile/src/components/template-editor.tsx:73`.
  - The `templates` row of `DATA_KIND_QUERY_KEYS` (`libs/core-react/src/lib/cache-refresh.ts`) does not refresh the deck
    subtree totals, the lesson rows, today's totals, or the statistics. The `cards` row refreshes all of them.
  - Until something else refreshes them, those screens keep their old numbers for the minute a query stays fresh.
  - Sync is not affected: each new card arrives as an envelope of its own, so the engine reports `cards` too
    (`crates/koloda/src/repo/sync/apply.rs`).
- KOL-1. Risk, Should-fix: "shows something" trims a different whitespace set from its TypeScript twin.
  Decision: fixed by item 2.
  - `card_layouts` (`crates/koloda/src/domain/entries.rs:171-186`) tests with `str::trim`; `getCardLayouts`
    (`libs/srs/src/lib/entries.ts:34-38`) uses JS `trim`.
    JS strips U+FEFF and keeps U+0085, and Rust does the opposite (`crates/koloda/src/domain/common.rs:10-11`).
  - It decides which cards an add, an edit, and a template save create, and the "would make no card" rejection.
    A value of only U+FEFF, a pasted byte-order mark, makes a card that shows nothing on desktop and the phone.
    A value of only U+0085 passes the form and is then rejected there.
  - `crates/koloda/tests/cases/entries.json:160` covers only ASCII spaces.
  - Introduced by `e973229d`.
- KOL-2. Spec violation, Should-fix: the storage-bucket decision does not classify `entries`.
  Decision: fixed by item 8.
  - The Global row of `docs/decisions/STORAGE-BUCKETS.md` leaves out `entries`, though "a new persisted item is
    classified in the change that adds it". Entries and their tags sync (`Kind::Entries`).

### Later

- TPL-2. Spec violation, Later: TEMPLATES.md §Layout restates the lesson's operation rules and now contradicts them.
  Decision: fixed by item 7.
  - TEMPLATES.md `:68-70` defines display, reveal, and type by what a lesson does; LESSON-SESSION.md
    (§Field Operations) is their home.
  - The copy lacks its exceptions: an empty field is not shown at all, and a markdown field set to type behaves like
    reveal.
- TPL-3. Improvement, Later: on web and desktop, each field row's Delete has the same accessible name, and so does each
  drag handle.
  Decision: fixed by item 4.
  - `libs/srs-react/src/lib/templates/template-fields-item.tsx:72` names every row's button "Delete field".
    A layout row's Delete is already numbered (`template-layout.tsx:196`).
  - `libs/ui/src/lib/primitives/dnd/draggable.tsx:22` renders `DragHandle` with its fixed label, for field rows
    (`template-fields.tsx:44`) and layout rows (`template-layout.tsx:160`).
  - The phone names all of them by position.
- TPL-4. Improvement, Later: the not-found paths miss twins, and a twin comment names a test that moved.
  Decision: fixed by item 6.
  - `crates/koloda/tests/integration/templates_integration_tests.rs:159` calls the not-found test the twin of a web
    test about locks, which moved to the shared repo cases in `bcddec31`.
  - That test sends no fields and no layouts, so it passes only because Rust looks the template up before it validates.
    The web parses first (`libs/db-sqlite/src/lib/templates.ts`, `updateTemplate`).
  - The web has no test for updating a missing template, and neither host has one for cloning a missing source.
- TPL-5. Risk, Later: on the phone, a failed decks or settings read disables Delete without saying why.
  Decision: fixed by item 3.
  - `apps/mobile/src/components/delete-template.tsx` shows a reason only once every read succeeds (`isKnown`), and
    disables Delete until then. After a failed read, Delete stays off with no reason.
  - TEMPLATES.md §Mobile App: "While delete is unavailable, the editor says why."
  - `delete-preset.tsx` has the same shape, with the presets list as a third read. No audit took it, so it is fixed
    here too.
- TPL-6. Improvement, Later: defensive optional chaining after the null guard in the web editor.
  Decision: fixed by item 5.
  - `template.tsx` returns when `!data`, then reads `data?.` five times and passes `data?.isLocked || false`.
- TPL-7. Product decision, Later: the editors offer "Type" for a markdown field, which then acts as reveal.
  Decision: skipped, deferred by the human (question 1).
  - Every layout row offers all three operations, whatever the field's type (`template-layout.tsx`, and
    `template-editor.tsx` on the phone).
  - A new template's Back is typed. A user who turns it into a markdown field, to add images, loses the typing box in
    lessons with no word why.
- KOL-3. Risk, Later: nothing outside one device's code keeps an entry to one card per layout.
  Decision: needs-decision, per question 2.
  - ENTRIES.md (§Cards of an Entry): an entry has one card for each layout that shows something of it.
  - `create_cards` (`crates/koloda/src/repo/entries.rs`) skips a layout only when this device already holds its card.
    The schema has no unique index on the entry and layout, and remote apply inserts a card without that check
    (`crates/koloda/src/repo/sync/apply.rs`, `insert_card`).
  - Two devices that each make the same layout show something of the same entry before they sync each mint a card with
    its own id. The entry then has two cards of that layout, with separate schedules.
  - Unconfirmed: it needs a two-device sync test.
  - The `crates/koloda` handoff from `card-variants` waits for the same rule: which replica creates the missing cards.
- KOL-4. Improvement, Later: the `update_template` trap comment names a connection that does not exist.
  Decision: fixed by item 6.
  - `crates/koloda/src/repo/templates.rs` guards against "a card the sync worker applies on its own connection".
    One connection serves the whole process (`crates/koloda/src/app/db.rs:24`). The race is an apply between two lock
    acquisitions, as `update_entry` says, and entries lock a template, not cards.
- KOL-5. Improvement, Later: card variants left the content type and the crate map under card names.
  Decision: fixed by item 9.
  - `CardContent` and `CardContentField` sit in `crates/koloda/src/domain/cards.rs:18`, `:48`; the TS twin is
    `EntryContent` in `libs/srs/src/lib/entries.ts`. `agents/RUST.md` asks each domain file to mirror one TS module.
  - The domain list in `crates/koloda/README.md` has no entries or tags.

### Resolved deferred entries

None. The report listed none for this area.

## Open questions

- [x] 1. TPL-7: should the template editor say that a markdown field set to Type is not typed? — Not in this task; it
  goes to `tasks/DEFERRED.md`. The idea there is a short note under the row, on every host. Refusing the choice would
  change the shared rule cases and reject stored templates.
- [x] 2. KOL-3: settle the one-card-per-layout rule here? — No, it is a task of its own. It needs a sync rule, a change
  to PROTOCOL.md, and a repair for spaces that already hold two cards. It would also close the `card-variants` handoff.

## Plan

- [x] 1. Refresh card counts after a template save (UIL-1)
  Goal: both template editors save with `useWriteMutation(…, ["templates", "cards"])`.
  - Tests in `template.test.tsx` and the phone's `template-editor.test.tsx`: after a save, the deck subtree totals,
    today's totals, and the statistics are invalidated.
  Constraints: the refresh table does not change. A template change without new cards must not refresh more on sync.
  Done when: the new tests fail on the old code and pass; `bun run check:changed` passes.
  Commit: Refresh card counts after a template save
  Depends on: none

- [x] 2. Test for a blank value the same way on every host (KOL-1)
  Goal: `card_layouts` trims the JS whitespace set.
  - `trim_title_value` (`domain/common.rs`) already does. Rename it for what it now serves, titles, notes, and entry
    values, and update its callers and its WHY.
  - `tests/cases/entries.json` gains a U+FEFF row, which shows nothing, and a U+0085 row, which shows something.
    Write both as JSON escapes, so an editor cannot strip them.
  Constraints: API keys and weights keep `str::trim`; they have no TS twin that trims.
  Done when: both rows fail on the old Rust code; the case tests of `crates/koloda` and `libs/srs` and
  `bun run check:changed` pass.
  Commit: Test for a blank value the same way on every host
  Depends on: none

- [x] 3. Say why Delete is off when a read failed on the phone (TPL-5)
  Goal: when a read that Delete waits for fails, the footer shows that error as it shows a failed delete, in
  `delete-template.tsx` and `delete-preset.tsx`. A failed delete's error comes first.
  - A test in each component's test file: a failed settings read shows its error and keeps Delete off.
  Constraints: Delete stays off until every read succeeds; the reasons and their order do not change.
  Done when: the new tests fail on the old code and pass; `bun run check:changed` passes.
  Commit: Say why Delete is off after a failed read on the phone
  Depends on: none

- [x] 4. Name each template row's Delete and drag handle (TPL-3)
  Goal: on web and desktop, "Delete field 2", "Drag handle of field 2", and "Drag handle of row 2 of layout 1".
  - `Draggable` takes an optional label for its handle and passes it on; the cards table's columns menu keeps the
    default.
  - Both catalogs, extracted and compiled.
  - A test in `template.test.tsx` finds the buttons of the second row by name.
  Constraints: the English names keep "Delete field" and "Drag handle" as their start, which both e2e suites match by
  substring, so no spec changes.
  Done when: the new test and `bun run check:changed` pass.
  Manual verify: none beyond a screen reader; an e2e run of `template-reorder.spec.ts` needs the human's approval.
  Commit: Name each template row's Delete and drag handle
  Depends on: none

- [x] 5. Drop needless null checks in the template editor (TPL-6)
  Goal: after the guard, `template.tsx` reads `data.` and passes `data.isLocked`.
  Constraints: no behavior change.
  Done when: `bun run check:changed` passes.
  Commit: Drop needless null checks in the template editor
  Depends on: 1

- [x] 6. Test the template repos' not-found paths on both hosts (TPL-4, KOL-4)
  Goal:
  - The Rust not-found update test sends valid content and loses the stale twin comment; the web gains its twin.
  - Each host gains a test that cloning a missing source fails with `not-found.templates.clone.source`.
  - The WHY in Rust `update_template` names the real race: sync applies over this one connection between two lock
    acquisitions, so an entry could land and lock the template.
  Constraints: tests and one comment; no repo behavior changes.
  Done when: the template tests of `crates/koloda` and `libs/db-sqlite`, and `bun run check:changed`, pass.
  Commit: Test the template repos' not-found paths on both hosts
  Depends on: none

- [x] 7. Point the template spec at the lesson's operation rules (TPL-2)
  Goal: TEMPLATES.md §Layout keeps the three operation names, as the editor's choices, and drops their study behavior
  for a pointer to LESSON-SESSION.md (§Field Operations). Run `bun run gen:help`.
  Constraints: docs and the generated help only.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Point the template spec at the lesson's operation rules
  Depends on: none

- [x] 8. Classify entries as global in the storage decision (KOL-2)
  Goal: the Global row of `docs/decisions/STORAGE-BUCKETS.md` lists `entries`, content and tags.
  Constraints: that row only.
  Done when: `bun run check:docs` passes.
  Commit: Classify entries in the storage-bucket decision
  Depends on: none

- [x] 9. Move the entry content type to the entries domain (KOL-5)
  Goal: `EntryContent` and `EntryContentField` live in `crates/koloda/src/domain/entries.rs`, and callers use them.
  - Regenerate the host types with `bun run gen:host-types`; `CardContentField.ts` becomes `EntryContentField.ts`.
  - The domain list in `crates/koloda/README.md` names entries and tags.
  Constraints: a rename and a move; the JSON on the wire and in the database does not change. No alias is left behind.
  Done when: `git grep CardContent -- crates libs/native-host` finds nothing; `bun run check:host-types`, the Rust
  tests, and `bun run check:changed` pass.
  Commit: Move the entry content type to the entries domain
  Depends on: 2

Item 1 fixes a bug that `3e1bea8d` brought, and item 2 one that `e973229d` brought, so their commits carry `Escapes:`.
Item 3's are `cf83bbca` for the template and `fd927714` for the preset.

## Outcome

Ten of the twelve findings are fixed; TPL-7 and KOL-3 are in `tasks/DEFERRED.md`.

- Saving a template in either editor refreshes the deck counts, lessons, and statistics at once, on every host.
- Rust tests an entry's value for blank with JS's whitespace set, so every host makes the same cards.
  `trim_title_value` is now `trim_js_whitespace`, and two shared rule cases pin the characters that differed.
- On the phone, the template and preset editors show a failed read's error while it keeps Delete off.
- On web and desktop, each template row's Delete and drag handle has a name of its own, in English and Russian.
- The web template editor has no null checks left after its guard.
- Both hosts test updating a missing template and cloning a missing source.
- TEMPLATES.md points at LESSON-SESSION.md for what the operations do, the storage-bucket decision lists `entries`, and
  the entry content type is `EntryContent` in `domain/entries.rs`.

Checks: the steps of `bun run check:changed` passed on the tip before Archive.
The new tests for items 1 to 4 failed on the old code, except the phone's deck-count assertion, which was added after
the fix.
No app, e2e suite, or phone ran; those checks are a handoff in `tasks/DEFERRED.md`.
The agent's self-review found that one missing assertion; no independent review ran.

Spec: docs/specs/TEMPLATES.md
Review: not run
Change rounds: 0
