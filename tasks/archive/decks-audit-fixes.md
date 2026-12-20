# Decks audit fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/DECKS.md, docs/specs/SYNC.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync-proto/README.md, crates/koloda-server/README.md, crates/koloda-sync/README.md, crates/koloda/src/repo/sync/README.md, crates/koloda/tests/repo-cases/README.md, agents/RUST.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md, agents/MARKDOWN.md, agents/DEPENDENCIES.md, apps/web-e2e/README.md, apps/electron-e2e/README.md, libs/e2e/README.md
Flow: local

## Intent

Settle every finding of the second decks audit (`decks`, DECK) as one task.

- The report (`decks` in the audit round of 15-16 Dec 2026) was written at `5137e7bb` (`main`).
  The previous decks audit is `tasks/archive/decks-audit.md`; nested decks landed in `tasks/archive/nested-decks.md`.
- Triage checked every finding again at `2893c2ba`, where this task branches; all fifteen still hold.
  Line numbers below are at `2893c2ba`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

The human decided at triage: a new space starts each kind at the schema its creator's app writes (DECK-5), so nested
decks and tags sync from the start, with no operator raise.

The report's verdict: the data layer of nested decks is sound and well mirrored.
Both hosts carry the same recursive CTE text, resolve orphans and cycles the same way, and the shared repo cases pin
chains, orphans, self-parents, cycles, and a deck hanging off a cycle.
Sync applies `decks.parent` as a soft register, remints it on join, re-encodes it on heal, and holds it below decks
schema 2.
No finding of the previous decks audit has come back.

Done when:

- a space created by an app with nested decks syncs deck moves and tags between its devices with no `write-schema`
  raise;
- on desktop and web, a deck delete cannot be confirmed until the dialog shows what it deletes;
- a move that takes a deck out of a synced cycle never turns the tree upside down, and web checks a move inside its
  write;
- a drag whose fresh read fails shows the error above the list;
- deck depth reaches assistive technology in the list and the parent picker;
- two-replica tests pin the deck parent collision outcomes the protocol states;
- DECKS.md describes the phone's flat list, one home for the orphan rule, a checkable cycle rule, and the ordering it
  really has.

## Scope

In: every finding below.
Out: the phone's deck tree (deferred handoff, `tasks/DEFERRED.md:79`); a sync status line for waiting moves (the
decision on DECK-5 makes it unnecessary for new spaces).

### Product decision

- DECK-5. Product decision, Should-fix: deck moves do not sync in any space until an operator raises it by hand, and
  nothing says so.
  Decision: fixed by item 1. A new space starts each kind at the creator's advertised schema (the human).
  - `crates/koloda-server/src/server.rs:105-123` (`create_space_db`) inserts `FIRST_SCHEMA` for every kind;
    PROTOCOL.md §Schema versions (`:2027`): "A new space starts every kind at schema 1."
  - Only `koloda-server write-schema` raises it (`server.rs:137`, `main.rs:248`).
  - Until then `Capture::write` keeps every `decks.parent` write in `sync_held` with the reason `space_schema`,
    including the parent captured with a new subdeck; the same holds for tags below `entries` schema 2.
  - So on a fresh space whose devices all run the nested-decks app, each device keeps its own tree indefinitely, while
    DECKS.md `:148-149` promises that "every device shows the same tree".
    SYNC.md says nothing; only `crates/koloda-server/README.md:87-89` tells the operator.
  - The create call carries no `koloda-schemas` header today: `crates/koloda-sync/src/client.rs:114` sends it only
    once the device has an epoch, and `CreateSpace` (`crates/koloda-sync-proto/src/transport.rs:242`) has no schema
    field.
  - It was decided as "behind the existing gate" in nested-decks (question 3); starting new spaces at schema 1 is the
    part revisited here.
- DECK-6. Product decision, Later: a subdeck moved out of a deck that another device deletes at the same time is
  deleted with it.
  Decision: accepted and documented by item 9 (the human, question 2).
  - `delete_deck` tombstones the subtree as the deleting device resolves it; a tombstone is terminal (PROTOCOL.md
    §Tombstones). If B moves C out from under P while A deletes P, C dies everywhere with its cards, and B's move is
    lost.
  - The mirror case is stated and kept, at the top level (DECKS.md `:116`; PROTOCOL.md `:474`).
    The move-out case is in neither DECKS.md §Deleting Decks nor the PROTOCOL.md collision table.
  - It follows from per-deck tombstones; cascade by parent is a rejected design (PROTOCOL.md §Rejected designs).

### Spec violation

- DECK-1. Spec violation, Should-fix: DECKS.md says the phone lists decks in tree order; the phone lists them flat by
  title.
  Decision: fixed by item 9.
  - `docs/specs/DECKS.md:154` (§Mobile App): "in the order §Listing and Navigation gives", which is a tree
    (`:131-133`).
  - `apps/mobile/src/components/decks-list.tsx:25` renders `getDecks` as one flat `FlatList` with no depth;
    `getDecks` orders by title alone (`crates/koloda/src/repo/decks.rs:74`).
    A subdeck "Anatomy" under "Zoology" lists first, unindented; two "Vocab" subdecks look the same.
  - The line predates nesting and nested-decks did not update it.
  - The deferred handoff `tasks/DEFERRED.md:79-84` (phone deck tree) claims DECKS.md §Mobile App says the phone lists
    decks flat; it does not.
- DECK-2. Spec violation, Should-fix: on desktop and web, a delete can be confirmed while the confirmation understates
  the subtree.
  Decision: fixed by item 6.
  - DECKS.md §Deleting Decks (`:105-107`): the confirmation states how many subdecks and cards go.
  - `libs/srs-react/src/lib/decks/delete-deck.tsx:21-23`: with `totals` undefined (loading or failed), both counts
    are 0, so `:52-54` shows "delete this deck?" only; Confirm is disabled only by a delete error (`:60`).
    The subtree delete still removes every deck and card below.
  - The phone disables Delete until the totals load (`apps/mobile/src/components/deck-details.tsx`).
  - Introduced by `9296a9bf` (Delete a deck with its subtree).
- DECK-3. Spec violation, Later: "ordered by title, ignoring case" holds only for ASCII letters.
  Decision: fixed by item 5, with real alphabetical order on both hosts (the human, question 3).
  - DECKS.md `:132`. Both hosts sort with `COLLATE NOCASE` (`crates/koloda/src/repo/decks.rs:74`, `:97`;
    `libs/db-sqlite/src/lib/decks.ts:78`; the overview at `crates/koloda/src/repo/lessons.rs:70` and
    `libs/db-sqlite/src/lib/lessons.ts:135`), which folds ASCII only.
  - Russian ships: "Яблоко" sorts before "банан", and every capitalized Cyrillic title before every lowercase one.
    The hosts agree, so it is not desync; the repo case "lists decks by title, ignoring case…" uses ASCII only.
  - The sort cannot stay in SQL on web: the installed `wa-sqlite` 1.0.0 exposes `create_function` but no collation
    registration (`node_modules/wa-sqlite/src/types/index.d.ts`). None of the five queries has a `LIMIT`, so sorting
    their rows in the repo after the query returns the same set.
- DECK-4. Spec violation, Later: DECKS.md states the orphan rule twice and words the cycle rule by creation time.
  Decision: fixed by item 9.
  - §Deleting Decks `:116` and §Listing and Navigation `:147` are one rule in two homes
    (`agents/FUNCTIONAL-SPECIFICATIONS.md`, One home per rule).
  - `:148` says "the one created first in the cycle's order shows at the top level"; the code picks the smallest id
    (`crates/koloda/src/repo/decks.rs:20-48`; PROTOCOL.md `:473`, `:624`).
    Joining with Add remints known ids with a fresh UUIDv7 and keeps `created_at` (PROTOCOL.md §Used database), so an
    older reminted deck can stay below a newer one.

### Risk

- DECK-7. Risk, Later: moving one deck out of a resolved cycle can put the deck that read as its parent under it.
  Decision: fixed by item 3.
  - Both hosts compare the requested parent with the resolved one and skip an unchanged write
    (`crates/koloda/src/repo/decks.rs:342-348`, `libs/db-sqlite/src/lib/decks.ts:178-180`), so the cycle's root
    keeps its stored parent; "Move to top level" on it is refused as idle by `deckDropParent`
    (`libs/srs/src/lib/deck-tree.ts:100`).
  - Scenario: devices make A ↔ B; A has the smaller id, so A reads as a root with B under it.
    The user drags B to the top level; A's stored parent is still B, no longer a cycle, so A now reads under B.
  - No repo case moves a cycle member (`crates/koloda/tests/repo-cases/decks.json:686`, `:820` cover refusal and
    delete only).
  - Introduced by `63bc2061` (Add and move decks under a parent).
- DECK-8. Risk, Later: web checks a move's parent outside the write transaction; desktop checks it inside.
  Decision: fixed by item 4.
  - Web `updateDeck` (`libs/db-sqlite/src/lib/decks.ts:165-205`) reads the deck, algorithm, template, and runs
    `checkParent` on `db`, then writes in `db.transaction` (`:195`).
    Rust runs `check_parent` inside `with_transaction` (`crates/koloda/src/repo/decks.rs:334-356`); web `addDeck`
    keeps its checks in one lock hold, with a WHY (`decks.ts:143-152`).
  - Two interleaved web writes (an assistant run and a drag, or a drag and a Details save) can each pass the check
    and store a cycle; reads resolve it, and DECK-7 then applies.
  - Introduced by `63bc2061`.
- DECK-9. Risk, Later: a drag whose fresh read fails shows nothing.
  Decision: fixed by item 7.
  - DECKS.md `:144`: "A move that fails shows its error above the list."
  - `handleMove` (`libs/app-react/src/lib/routes/_.decks.tsx:32-38`) awaits `queryClient.fetchQuery` outside the
    mutation; `onDragEnd` drops the promise (`libs/srs-react/src/lib/decks/deck-tree-list.tsx:68-72`), so a rejected
    read is an unhandled rejection, and only `move.error` reaches the list (`_.decks.tsx:48-52`).
    A deck deleted meanwhile (`!fresh`) returns silently.
  - Introduced by `aaba3489` (Move a deck by dragging it in the deck list).

### Improvement

- DECK-10. Improvement, Should-fix: no test syncs a deck parent between replicas or applies a deck tombstone with a
  surviving subdeck.
  Decision: fixed by item 2.
  - PROTOCOL.md §Collision outcomes has three deck-parent rows (`:472-474`); DECKS.md `:116` and `:148-149` state two
    as product behavior.
  - `crates/koloda/tests/integration/sync_collision_integration_tests.rs` has no deck-parent case; its deck case is
    rename versus notes (`:221`).
  - The only apply test of `decks.parent` is single-replica
    (`a_remote_parent_is_stored_as_it_came_and_read_resolved`, `sync_schemas_integration_tests.rs`).
    If `delete_subtree` (`crates/koloda/src/repo/sync/apply.rs:1051`) began deleting decks by `parent_id`, every test
    would still pass.
- DECK-11. Improvement, Later: three deck tests do not check what their names claim.
  Decision: fixed by item 10.
  - `libs/srs-react/src/lib/decks/delete-deck.test.tsx:45-49` seeds 3 cards but asserts only the message id, which
    does not change with the count.
  - `crates/koloda/tests/integration/decks_sync_integration_tests.rs:237`
    (`deleting_a_deck_records_one_tombstone_for_the_whole_subtree`) deletes a deck with no subdecks; it pins the
    cards cascade, and its name contradicts `:267`.
  - `libs/srs-react/src/lib/decks/deck-tree-list.test.tsx:130-133` re-tests `deckDropParent`'s refusals
    (`libs/srs/src/lib/deck-tree.test.ts`) through `dropMove` with no WHY (`agents/TESTING.md`, One home per
    behavior).
- DECK-12. Improvement, Later: `deckPath` in `libs/srs` is dead, and its copy has drifted.
  Decision: fixed by item 10.
  - `libs/srs/src/lib/deck-tree.ts:72`, exported at `libs/srs/src/index.ts:108`, tested at `deck-tree.test.ts:59`;
    the only other mention is the doc comment at `libs/ai/src/lib/assistant-tools.ts:876` ("Mirrors SRS `deckPath`").
  - `deckPath` joins with `" / "`, the assistant with `" › "`.
- DECK-13. Improvement, Later: a deck's depth is hidden from assistive technology in the list and the parent picker.
  Decision: fixed by item 8.
  - The depth dots are `aria-hidden` (`libs/srs-react/src/lib/decks/deck-depth-dots.tsx:25`); the sidebar rows are
    plain links with no level (`libs/app-react/src/lib/routes/_.decks.tsx:58-68`); a picker option's `textValue` is
    the bare title (`libs/srs-react/src/lib/decks/deck-parent-picker.tsx:58`).
  - DECKS.md allows equal titles, so two "Vocab" options under different parents sound the same.
- DECK-14. Improvement, Later: two components declare inline prop types.
  Decision: fixed by item 10.
  - `TopLevelDrop` (`libs/srs-react/src/lib/decks/deck-tree-list.tsx:147`) and `DeckTreeChevron`
    (`deck-tree-toggle.tsx:39`) break `agents/CODE-STYLE.md` (Props Types).
- DECK-15. Improvement, Later: neither e2e suite has a nested-deck flow.
  Decision: fixed by item 11 (the human, question 4).
  - `apps/web-e2e/src` and `apps/electron-e2e/src` have `deck-add`, `deck-delete`, `deck-edit`, `deck-reset` only.
  - Known in part: the deferred handoff "run the web, desktop, and phone checks for nested decks"
    (`tasks/DEFERRED.md:322`) covers manual checks, not e2e specs.

### Resolved deferred entries

None. The report found every deferred entry for decks still holding; item 9 corrects the Evidence line of the phone
deck tree handoff (DECK-1).

## Open questions

- [x] 1. DECK-5 settles new spaces only. Should DECKS.md (or SYNC.md) also say that in a space created before this
  change, moves stay on the device until the server's operator raises `decks`? — yes, one sentence in SYNC.md, in
  item 1 (the human)
- [x] 2. DECK-6: accept that a subdeck moved out of a deck another device deletes at the same time is deleted with it,
  and document it in PROTOCOL.md §Collision outcomes and DECKS.md §Deleting Decks? — accept and document, in item 9
  (the human)
- [x] 3. DECK-3: narrow DECKS.md, or sort Unicode-aware on both hosts? — real alphabetical order, with the
  `icu_collator` crate on the native hosts and `Intl.Collator` on web (the human). The crate was checked on 2026-12-20
  (`agents/DEPENDENCIES.md`): https://crates.io/crates/icu_collator, ICU4X from unicode-org, license Unicode-3.0;
  latest 2.4.1 published 2026-12-03, none yanked; about 1M downloads a week; owners `zbraniecki` and the
  `unicode-org` team `icu4x-release`; MSRV 1.88 against the repo's 1.98.1. Approving the plan approves the crate.
- [x] 4. DECK-15: write `deck-nest.spec.ts` for both e2e suites here, or defer it? — write it here, in item 11 (the
  human). On 2026-12-20 the human approved running these specs in that session; a later session asks again before it
  runs them (`AGENTS.md`, Verification).

## Plan

- [x] 1. Start a new space at its creator's schemas (DECK-5)
  Goal: the creator's app advertises what it writes on `POST /v1/spaces`, and the server starts the space there.
  - Client: `create_space` (`crates/koloda-sync/src/engine.rs:639`) sends the `koloda-schemas` header
    (`encode_schemas(|kind| kind.spec().schema)`) on the create call, though the device has no epoch yet;
    `Client::request` (`crates/koloda-sync/src/client.rs:108`) sends it today only with an epoch.
  - Server: `create` (`crates/koloda-server/src/spaces.rs`) reads the header when present; a value that does not
    decode is `bad_request`, as on device calls (`auth.rs` `requested_schemas`).
    `create_space_db` (`server.rs:105`) inserts, per `Kind::ALL`, the advertised schema, or `FIRST_SCHEMA` for a kind
    the value omits, a value below it, or no header (an older app). Kinds the server does not know are ignored.
    The creator's device record stores the value as its advertised schemas, as a device call would.
  - Docs: PROTOCOL.md §Schema versions replaces "A new space starts every kind at schema 1" with the rule above, and
    says a device that later joins with an older app has its writes held (`held { schema }`), as after a raise;
    the raise walkthroughs for `decks` and `entries` say they apply to a space created before its app had the kind's
    new schema. §Endpoints says the create call carries the header too.
    `crates/koloda-server/README.md:87-89` says the same for the operator.
    SYNC.md says, in one sentence, that in a space created before the user's app could move decks, moves stay on the
    device until the server is updated for them (question 1); §Creating a Space says what else the user sees, if
    anything (FUNCTIONAL-SPECIFICATIONS: behavior only). `bun run gen:help`.
  - Tests: server (`crates/koloda-server/tests/server/schema_tests.rs`): a create with `decks=2` starts `decks` at 2
    in the creator's `meta.device.write_schema`, a create without the header starts every kind at 1, and a malformed
    header is refused with nothing created. Client: the create request carries the header.
    Tests that rely on a new space holding `decks.parent` create it at schema 1 explicitly.
  Constraints: no change to `CreateSpace`'s body (`deny_unknown_fields` would make an older server refuse it); no
  change to `write-schema` or to how a device seals.
  Done when: `cargo test -p koloda-server -p koloda-sync -p koloda-sync-proto` and `bun run check:changed` pass.
  Found while implementing: the creator's device record does not store the header; nothing reads it before the
  device's first call writes it. The client now sends the header on every call; the server ignores it outside device
  calls and creation. The engine tests' raw client seals at this app's schema, as a device in a new space does, and
  the server tests' harness creates spaces without the header, so they stay at schema 1. SYNC.md got one sentence
  only: it sits at the 16 KB help-topic limit (16,350 bytes after).
  Commit: Start a new space at its creator's schemas
  Depends on: none

- [x] 2. Pin deck parent collisions between two replicas (DECK-10)
  Goal: in `crates/koloda/tests/integration/sync_collision_integration_tests.rs`, two `Pair` cases with both replicas
  noted at decks schema 2 (`note_write_schemas`, as `sync_schemas_integration_tests.rs` does):
  delete P on A while B moves a deck under P, then settle both orders: the moved deck survives and reads as a root on
  both; move X under Y on A and Y under X on B: both replicas read the same tree, the lower id as the root.
  Extend the file's header comment if it lists what it covers.
  Constraints: tests only (`agents/TESTING.md`, §Sync crates).
  Done when: `cargo test -p koloda` and `bun run check:changed` pass.
  Commit: Pin deck parent collisions between two replicas
  Depends on: none

- [x] 3. Clear a cycle root's stored parent when a move breaks the cycle (DECK-7)
  Goal: when a move changes the parent of a deck that sits in a stored cycle, the same transaction writes null to the
  stored parent of the deck that read as that cycle's root, on both hosts (`update_deck` in
  `crates/koloda/src/repo/decks.rs`, `updateDeck` in `libs/db-sqlite/src/lib/decks.ts`), so the tree the user saw
  keeps its shape. On desktop the same commit captures `decks.parent` for the root too.
  Tests: a shared repo case in `crates/koloda/tests/repo-cases/decks.json`: A ↔ B with A the root; moving B to the
  top level leaves both at the top level. A Rust sync test that the commit captures both parents.
  Constraints: twins with matching INVARIANT comments; no change to how reads resolve cycles.
  Done when: `cargo test -p koloda`, the `db-sqlite` tests, and `bun run check:changed` pass.
  Found while implementing: the `updateDeck` repo-case adapters now return `{ deck, decks }`, so a case sees the other
  deck's parent; the four `returns` cases are wrapped in `deck`.
  Commit: Clear a cycle root's stored parent when a move breaks the cycle (body: `Escapes: 63bc2061`)
  Depends on: none

- [x] 4. Check a web deck move inside its write transaction (DECK-8)
  Goal: move `updateDeck`'s reads, `checkParent`, and the unchanged check into its `db.transaction`
  (`libs/db-sqlite/src/lib/decks.ts`), as `addDeck` does and Rust `update_deck` does.
  Item 3's root clear stays in the same transaction.
  Done when: the `db-sqlite` tests and `bun run check:changed` pass.
  Commit: Check a web deck move inside its write transaction (body: `Escapes: 63bc2061`)
  Depends on: 3

- [x] 5. Order decks alphabetically in every script on both hosts (DECK-3)
  Goal: decks and the lessons overview sort by title in the Unicode root collation at secondary strength (case
  ignored, accents not), then by id, on both hosts, so "ёж" sorts among the "е" titles and "Яблоко" after "банан".
  - Native: add `icu_collator` 2.4 to `crates/koloda` with `cargo add`, pinned as neighboring entries are
    (`agents/DEPENDENCIES.md`). One collator built once (root locale, `Strength::Secondary`) sorts the rows of
    `get_decks`, `get_decks_by_ids` (`crates/koloda/src/repo/decks.rs:74`, `:97`), and the lessons overview
    (`crates/koloda/src/repo/lessons.rs:70`); the three `ORDER BY d.title COLLATE NOCASE, d.id` clauses go.
    Prefer `CollatorBorrowed::new_root` if the root-only baked data keeps the addon and phone library smaller; report
    the size of the desktop addon and the phone library before and after in the commit body.
  - Web: one `Intl.Collator("und", { sensitivity: "accent" })` sorts `getDecks` (`libs/db-sqlite/src/lib/decks.ts:78`)
    and the lessons overview (`libs/db-sqlite/src/lib/lessons.ts:135`) the same way; first confirm in a test that the
    collator resolves to the root collation and not the browser's locale.
  - Twins with matching comments naming the rule; the shared ordering lives in one helper per host.
  - Tests: shared repo cases in `crates/koloda/tests/repo-cases/decks.json` (and the lessons overview's file) with
    Cyrillic (including "ё"/"Ё"), accented Latin, and mixed-case titles, plus equal titles ordered by id; replace the
    ASCII-only "lists decks by title, ignoring case…" case if the new ones cover it.
  - DECKS.md §Listing and Navigation (`:132`): "ordered alphabetically by title, ignoring case"; `bun run gen:help`.
  The lockfile may move `icu_normalizer` and its siblings from 2.2 to 2.4 for `url`'s `idna`; name it in the body.
  Constraints: no change to the SQL other than dropping the `ORDER BY`; the deck tree keeps taking siblings in list
  order (`libs/srs/src/lib/deck-tree.ts`).
  Done when: `cargo test -p koloda`, the `db-sqlite` tests, and `bun run check:changed` pass.
  Found while implementing: `Intl.Collator("und")` resolves to the runtime's default locale (`en-US` in Node and
  Bun), so web uses `"en"`, which CLDR leaves untailored, the root order. `new_root` (feature `unstable`) adds about
  320 KB to the release desktop addon against 1.3 MB for `try_new`. No test pins the web collator's locale: the
  runtime's default cannot be changed inside one test run, and checking the literal would only detect change.
  Commit: Order decks alphabetically in every script
  Depends on: none

- [x] 6. Wait for subtree totals before a deck delete can be confirmed (DECK-2)
  Goal: in `libs/srs-react/src/lib/decks/delete-deck.tsx`, Confirm is disabled until `totals` is defined; a failed
  totals read shows its error in the dialog (`formatAppError`), as the phone waits for them.
  Tests: in `delete-deck.test.tsx`, a pending totals promise keeps Confirm disabled and shows no count; a rejected one
  shows the error.
  Done when: the `srs-react` tests and `bun run check:changed` pass.
  Commit: Wait for subtree totals before a deck delete can be confirmed (body: `Escapes: 9296a9bf`)
  Depends on: none

- [x] 7. Show a failed read when a deck drag cannot move (DECK-9)
  Goal: the fresh read in `handleMove` (`libs/app-react/src/lib/routes/_.decks.tsx`) runs where `move.error`
  carries its failure, for example inside the mutation's function, so a rejected read shows above the list and no
  promise is dropped. A deck deleted meanwhile stays a silent no-op, or shows the not-found error; choose by DECKS.md
  `:144` and say which in the commit.
  Tests: a rejected fresh read shows the error above the list.
  Done when: the `app-react` tests and `bun run check:changed` pass.
  Found while implementing: the read and the save are one mutation in `useMoveDeck`
  (`libs/app-react/src/lib/hooks/use-move-deck.ts`), tested with `renderHook`, since no route in `app-react` has a
  test harness. A deck deleted meanwhile shows the not-found error: DECKS.md says a move that fails shows its error.
  Commit: Show a failed read when a deck drag cannot move (body: `Escapes: aaba3489`)
  Depends on: none

- [x] 8. Tell assistive technology each deck's level (DECK-13)
  Goal: each parent picker option (`deck-parent-picker.tsx:58`) carries the deck's path as its `textValue`, joined
  as the assistant joins it; each row of the deck list (`deck-tree-list.tsx`, the sidebar links in `_.decks.tsx`)
  exposes its level, for example `aria-level` inside a list or tree role that React Aria and the drag rows accept.
  New strings follow `agents/I18N.md` in en and ru.
  Tests: the picker option's accessible name is the path; a subdeck row reports level 2.
  Done when: the `srs-react` and `app-react` tests and `bun run check:changed` pass.
  Found while implementing: the path is the option's `aria-label`, not its `textValue`, so typing a title still finds
  the deck. The picker builds it with `deckPath`, now joined with `" › "` like the assistant's, so `deckPath` is no
  longer dead and item 10 keeps it. The rows sit in a `list` role with `aria-level` on each `listitem`; no new strings.
  Commit: Tell assistive technology each deck's level
  Depends on: none

- [x] 9. Correct DECKS.md's phone list, orphan, and cycle rules (DECK-1, DECK-4, DECK-6)
  Goal: in `docs/specs/DECKS.md`:
  - §Mobile App (`:154`): the Decks tab lists every deck flat, by title, with no tree or collapsing.
  - The orphan rule lives in §Listing and Navigation (`:147`); §Deleting Decks (`:116`) points to it.
  - The cycle rule (`:148-149`) becomes a fixed pick every device makes the same way, not creation order.
  - §Deleting Decks gets the move-out sentence (question 2), and PROTOCOL.md §Collision outcomes the row
    "Delete a deck on A, move a subdeck out of it on B | Delete wins; the subdeck is deleted with its cards".
  Correct the Evidence line of the phone deck tree handoff in `tasks/DEFERRED.md:79-81` (DECKS.md §Mobile App did not
  say flat). Run `bun run gen:help`.
  Constraints: docs only.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Correct the decks spec's phone list, orphan, and cycle rules (body: `Escapes: nested-decks`)
  Depends on: none

- [x] 10. Tidy deck tests, dead deckPath, and prop types (DECK-11, DECK-12, DECK-14)
  Goal:
  - `delete-deck.test.tsx`: the no-subdeck case asserts the count (through the plural's arguments or a message the
    count changes); after item 6 it may already.
  - Rename `deleting_a_deck_records_one_tombstone_for_the_whole_subtree` after what it pins, the cards cascade.
  - Drop the `dropMove` refusal case (`deck-tree-list.test.tsx:130-133`), keeping the `TOP_LEVEL_DROP` mapping cases.
  - Keep `deckPath`: item 8 uses it and aligns its separator, which settles DECK-12.
  - Add `TopLevelDropProps` and `DeckTreeChevronProps`.
  Done when: `cargo test -p koloda`, the `srs`, `srs-react`, and `ai` tests, and `bun run check:changed` pass.
  Found while implementing: the shared Lingui macro mock drops a plural's count, so `delete-deck.test.tsx` mocks
  `plural` to keep it. The Rust test is now `deleting_a_deck_with_cards_records_one_tombstone_and_drops_the_cards_stamps`.
  "Mirrors SRS `deckPath`" stays in `assistant-tools.ts`: since item 8 both join with `" › "`.
  Commit: Tidy deck tests and prop types (renamed: item 8 keeps `deckPath`)
  Depends on: 6


- [x] 11. Add a nested-deck flow to both e2e suites (DECK-15)
  Goal: `deck-nest.spec.ts` in `apps/web-e2e/src` and `apps/electron-e2e/src`, mirrored flow for flow and using the
  shared helpers (`libs/e2e`): add a deck under a parent and see that it takes the parent's preset and template; move
  a deck with the Details parent picker and see it under its new parent in the list; delete the parent and see the
  confirmation count its subdecks and cards, then the subtree gone.
  Constraints: no drag in the specs (pointer only, covered by unit tests); no sync flow.
  Done when: both specs pass, run one spec at a time as each README says (the human's approval, question 4), and
  `bun run check:changed` passes.
  Found while implementing: the shared `createDeck` (`libs/e2e`) takes a `parentTitle`; the specs find each row's
  level by item 8's `aria-level`. Both specs passed on 2026-12-20, each run alone.
  Commit: Add a nested-deck flow to both e2e suites
  Depends on: 6

## Outcome

All 15 findings are settled; nothing is left for `tasks/DEFERRED.md`.

- A new space starts each kind at the schemas its creator's app advertises, so deck moves and tag changes no longer
  wait in a new space (DECK-5). A space an older app created still waits for its operator (SYNC.md).
- Deck moves: two-replica tests pin parent collisions; a move out of a stored cycle clears the cycle root's stored
  parent on both hosts; web checks a move inside its write transaction; a failed read in a drag shows its error.
- Deck lists and the lessons overview sort alphabetically in every script, ignoring case: `icu_collator`'s root
  collator on native (desktop addon +326 KB, Android library +352 KB), `Intl.Collator("en")` on web.
- The delete confirmation waits for the subtree totals; deck rows report their level and picker options their path.
- DECKS.md now says the phone lists decks flat, keeps the orphan rule in one home, and states the cycle rule as a
  pick every device makes the same way; PROTOCOL.md gains the delete-versus-move-out collision row.
- Both e2e suites have `deck-nest.spec.ts`; each passed on 2026-12-20.
- Plan changes: item 8 keeps `deckPath` (it names picker options), so item 10 does not delete it.

Spec: docs/specs/DECKS.md, docs/specs/SYNC.md
Review: nit 1 (docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, a wrong twin name; self-review, fixed)
Change rounds: 0
