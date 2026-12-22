# Sync engine and server fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync-proto/README.md, crates/koloda-server/README.md, crates/koloda-sync/README.md, crates/koloda/src/repo/sync/README.md, agents/RUST.md, docs/specs/SYNC.md, docs/specs/ASSISTANT-DATA-ACCESS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, crates/koloda-host/README.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle the open findings about the sync engine, protocol, and server from the audit round of 15-21 Dec 2026.

- The eleven findings (SYNE, SYNC, SYNP) come from `tmp/audits/koloda-audit-2026-12-15-combined.md`, area 1.
  They were audited at `2893c2ba` and `ac6d759b`.
- Triage read the cited code again at `51e2765a`, where this task branches; all eleven still hold, SYNC-1 in part.
  Triage added two findings in the same code, TRI-1 and TRI-2.
  Both come from reading the code; no test has reproduced any of the thirteen.
- Line numbers below are at `51e2765a`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- a file that forks or re-attaches with writes in `sync_held` can still edit, push, and release them;
- no write stays in `sync_held` once the reason it was held for is gone;
- a remote tag list the app cannot read holds the lane instead of breaking entry reads;
- a space never writes a kind at a schema its server cannot read;
- the user can tell why a change waits to upload (per question 1);
- PROTOCOL.md matches what the server sends and stores.

## Scope

In: every finding below.
Out:

- the other areas of the audit round, including the sync screens (SYNC-2 to SYNC-8);
- the flaky header-deadline tests on macOS (`tasks/DEFERRED.md`, `crates/koloda-server`), a known handoff;
- the card a synced entry lacks for a new layout (`tasks/DEFERRED.md`, `crates/koloda`), which needs a rule first.

### Risk

- SYNE-1. Risk, Must-fix: after a fork or re-attach, new seqs collide with `sync_held` keys.
  Decision: fixed by item 1.
  - `renumber` (`crates/koloda/src/repo/sync/switch.rs:153-176`) numbers the outbox from 1 and sets
    `next_sender_seq` just past it. `sync_held` rows keep their old seqs, and `sender_seq` is that table's primary key.
  - The rest of the code treats the outbox and `sync_held` as one seq space, so once a new seq reaches a held one:
    - a capture that waits for its schema inserts at a taken key (`capture.rs:178`), and the user's edit fails;
    - a `held` push outcome does the same (`outbox.rs:226`), so `settle_push` fails and push repeats it every cycle;
    - a capture that replaces a row deletes that seq from both tables (`capture.rs:163-164`), so an unrelated write
      is lost.
  - The doc at `switch.rs:152` says held rows "were consumed under the old sender"; `space_schema` rows were never
    sent.
  - New spaces no longer fill `sync_held` with `space_schema` rows (`026cac52`).
    Spaces an older app created still do, as do quota, schema, and dependency holds.
  - Raising only `next_sender_seq` is not enough: an outbox row numbered from 1 can itself come back `held`, or be
    replaced, at a held row's seq.
  - Introduced by `725db8b9`.
- SYNE-2. Risk, Should-fix: a `held { schema }` row that arrives after the raise was noted never releases.
  Decision: fixed by item 2.
  - `note_write_schemas` looks at `schema` rows only when the stored schemas change (`outbox.rs:358-377`).
  - `reseal_unsent` skips rows in flight (`outbox.rs:395`), so a row whose push was lost goes out again at the old
    schema and comes back `held { schema }`, after the change was noted.
  - It then waits until some kind is raised again. The write is lost silently.
  - `a_write_the_space_held_for_schema_goes_out_again_at_the_raised_schema`
    (`sync_schemas_integration_tests.rs:205`) covers only a hold before the raise is noted.
- TRI-1. Risk, Should-fix: a `held { dependency }` row that arrives after its create was released never releases.
  Decision: fixed by item 2 (question 4).
  - `release_held` does nothing unless a row is held for `quota` (`outbox.rs:313-323`), and `note_write_schemas` takes
    `dependency` rows only beside a `schema` one.
  - Scenario: a create is held for quota, and the push of its dependent loses its reply.
    The next record shows room, so the create goes back to the tail while the dependent stays in flight.
    The dependent goes first, comes back `held { dependency }`, and the create then applies.
    Nothing is held for quota any more, so the dependent waits until some later quota or schema hold.
  - `nothing_is_released_while_no_write_is_held_for_quota` (`sync_outbox_integration_tests.rs:477`) and PROTOCOL.md
    §Push outcomes ("Nothing moves while no row is held for `quota`") pin the rule that strands it.
- SYNE-4. Risk, Later: waiting rows of a deleted entity stay in `sync_held` until a raise.
  Decision: fixed by item 4.
  - `Capture::delete` (`capture.rs:207`) and `drop_pending_subtree` (`apply.rs:1015`) leave the `space_schema` rows of
    the entity and its descendants. Only a release drops them, when `Home::of` finds no register.
  - Until then they count as changes waiting to upload.
    This affects only a space whose schema is below the app's.
- SYNP-1. Risk, Should-fix: `write-schema` can raise a kind past what this server can read.
  Decision: fixed by item 5.
  - `raise_write_schema` (`crates/koloda-server/src/server.rs:150-184`) checks the step and the devices, never
    `kind.spec().schema`. PROTOCOL.md §Schema versions says to upgrade the server first; nothing enforces it.
  - An older server would then take newer-schema pushes and decode their headers with its older registry: a new group
    fails the whole push as `bad_request`, and a changed ref or parent is judged by the old rules.
- TRI-2. Risk, Should-fix: a new space can start past what its server can read.
  Decision: fixed by item 5 (question 4).
  - `create_space_db` (`server.rs:105-131`) stores the creator's advertised schema with a lower bound only, so a newer
    app that creates a space on an older server leaves it in the state SYNP-1 describes.
  - `a_new_space_starts_each_kind_at_the_schema_its_creator_advertised` (`schema_tests.rs:208`) pins it with
    `entries=3`, above the registry's 2.
  - Introduced by `026cac52`.

### Spec violation

- SYNE-3. Spec violation, Should-fix: apply stores a remote tag list without checking that it reads.
  Decision: fixed by item 3.
  - `breaks_domain_rule` (`apply.rs:230`) has no arm for `Payload::EntryTags`.
  - The row mapper parses `Vec<String>` (`crates/koloda/src/repo/entries.rs:33`), and `select_tags` runs `json_each`
    over every entry, so one bad value fails entry reads and the tag list.
  - PROTOCOL.md §Corrupt envelopes makes a value the readers refuse corrupt; its list (`:1245`) omits tags.
  - Introduced by `727fd9c7`.
- SYNC-1. Spec violation, Should-fix: changes that wait for the space's schema count as waiting to upload, with no
  reason.
  Decision: fixed by item 6, per question 1.
  - Partly fixed: new spaces start at the creator's schemas (`026cac52`), and SYNC.md §Creating a Space says that a
    space an older version created waits for its operator.
  - `held_count` (`outbox.rs:302`) counts every `sync_held` row whatever its reason. The status carries one `held`
    number, both apps add it to `pending` (`sync-messages.ts:33`), and so does the assistant
    (`libs/ai/src/lib/assistant-tools.ts:726`).
  - The indicator shows "up to date" beside a count that never drops.
    SYNC.md §When Sync Stops lists neither wait: for the operator's raise (`space_schema`), or for an update of an app
    older than the space (`schema`).
  - The WHY comments at `sync-messages.ts:32` and `assistant-tools.ts:725` name only the full space.
- SYNP-2. Spec violation, Should-fix: PROTOCOL.md §Payloads has no row for `typedAnswer`, and its schema-1 addition is
  not on record.
  Decision: fixed by item 8, per question 2.
  - `PROTOCOL.md:196` lists the `value` payload for three learning groups; the Groups table (`:302`), `registry.rs:237`,
    and `payload.rs:456` have a fourth. A second implementation built from §Payloads would refuse it.
  - `fb4e5e59` added the group and left `settings.learning` at schema 1. §Schema versions says adding a group bumps
    the schema, and ruling 27 names only template layouts as an in-place change.
  - The reset of every space on 2026-12-16 came later, so no live space holds an app without the group.
- SYNP-3. Spec violation, Later: §Errors does not list two status and code pairs the server sends.
  Decision: fixed by item 8.
  - `:1103` gives `internal` as 500 only; `crates/koloda-server/src/http.rs` answers a late body `408` with that code.
  - `:1100` leaves out that `too_large` also answers a media file past its mime's cap and a chunk over 8 MiB
    (`crates/koloda-server/src/media.rs`).
- SYNP-4. Spec violation, Later: a media upload under way resumes its start while the space is over quota.
  Decision: fixed by item 8, in the spec. The device waits either way, so the behavior stays.
  - `:1197` says the start is `507` unless the space stores the bytes. `begin` in `media.rs` answers an upload under
    way with its offset before the room check, and its next chunk is `507`.

### Improvement

- SYNP-5. Improvement, Later: the protocol README says `payload.rs` holds schema-1 payloads.
  Decision: fixed by item 8.
  - `payload.rs` decodes every schema up to the kind's own, and reseals.
- SYNP-6. Improvement, Later: the server computes a delete's cascade two ways.
  Decision: fixed by item 7.
  - `cascade_counts` (`crates/koloda-server/src/log.rs:127`), which describes a `drop-envelope`, walks the tree in Rust
    with one query per entry and card. `remove_descendants` (`:454`) selects the same set through `temp.cascade`.
  - They agree today; a new descendant kind has to be added to both.

### Resolved deferred entries

None. The report listed none for this area, and this task does not change what the two entries in Scope (Out) describe.

## Open questions

- [x] 1. SYNC-1: show the reason in the status, or only document it? `decks-audit-fixes` left a status line out,
  because new spaces no longer need one. But every later schema raise makes existing spaces wait again, and backlog
  items such as `deck-description` and `card-suspend` are likely to need one.
  — Show it, as item 6 says.
- [x] 2. SYNP-2: rulings change only by a new decision. May ruling 27 name `typedAnswer` beside template layouts as an
  in-place change? — Yes, since it records what already happened.
- [x] 3. SYNE-1: item 1 stops new collisions. A file that already switched with rows in `sync_held` can still hold
  colliding numbers. Repair those files too? — No, while the project is pre-release.
- [x] 4. Fix TRI-1 and TRI-2 here, though the audit did not report them? — Yes; each shares the code, and the commit,
  of an audited finding.

## Plan

- [x] 1. Keep pending seqs when a file switches devices (SYNE-1)
  Goal: a switch to a new device id never gives a write a seq that a `sync_held` row has.
  - In `crates/koloda/src/repo/sync/switch.rs`, `renumber` keeps each outbox row's seq and `next_sender_seq`.
    It still takes rows out of flight, and moves the sender of the register, origin, or tombstone each row wrote to
    the new device. Rename it and rewrite its doc to match. The outbox and `sync_held` never share a seq under one
    sender, so they do not after the switch either.
  - A new sender has consumed nothing, and its seqs only have to increase, so its first may be above 1
    (PROTOCOL.md §Sender sequence).
  - Docs: PROTOCOL.md §Behind its own record step 4 and its uses of "renumber", §Re-attach, and the Device switch
    part of `crates/koloda/src/repo/sync/README.md`.
  - Tests in `sync_switch_integration_tests.rs`: `registers_and_origins_follow_the_new_numbers_and_held_rows_stay`
    follows the new rule. New cases, each with a held row before the switch: a capture that waits for its schema
    succeeds; a write that comes back `held` settles; replacing a pending row leaves the held one.
    The fork cases in `crates/koloda-sync/tests/engine/fork_tests.rs` already push a first seq above 1.
  Constraints: no change to receipts, classification, or re-stamping.
  Done when: `cargo test -p koloda -p koloda-sync` and `bun run check:changed` pass.
  Commit: Keep pending seqs when a file switches devices (body: `Escapes: 725db8b9`)
  Depends on: none

- [x] 2. Release a held write whenever its reason is gone (SYNE-2, TRI-1)
  Goal: a hold that arrives late is released like one that arrived in time.
  - `note_write_schemas` in `crates/koloda/src/repo/sync/outbox.rs` checks `schema` rows on every record, as it does
    `space_schema` rows, and releases each whose header schema is not the one the app now seals at.
    `reseal_unsent` still runs only on a change.
  - `release_held` also releases a `dependency` row once no entity it names (its id, parent, and hard refs) has a
    create in `sync_held` or `sync_outbox`. Its rule for `quota` rows stays.
  - Docs: PROTOCOL.md §Push outcomes (the "Nothing moves" sentence) and §Schema versions; the Push settlement part of
    the sync README.
  - Tests: in `sync_schemas_integration_tests.rs`, a raise noted while a row is in flight, then its
    `held { schema }` outcome, then the same record: the row goes out at the new schema. In
    `sync_outbox_integration_tests.rs`, TRI-1's scenario; `nothing_is_released_while_no_write_is_held_for_quota`
    narrows to a dependent whose create is still held.
  Constraints: a write the space would hold again for the same reason must not be released on every record.
  Done when: `cargo test -p koloda -p koloda-sync` and `bun run check:changed` pass.
  Commit: Release a held write whenever its reason is gone (body: `Escapes: 1832b305, bc836585`)
  Depends on: none

- [x] 3. Hold a remote tag list the app cannot read (SYNE-3)
  Goal: `breaks_domain_rule` in `crates/koloda/src/repo/sync/apply.rs` refuses an `EntryTags` payload whose text does
  not parse as `Vec<String>`, so the lane holds as corrupt.
  - PROTOCOL.md §Corrupt envelopes adds tags to its list of unreadable values.
  - Test: a tags case in `a_value_the_readers_refuse_holds_and_every_list_still_reads`
    (`sync_holds_integration_tests.rs`), with `get_tags` among the lists it reads.
  Constraints: only what the readers refuse; no check of a tag's spelling or length.
  Done when: `cargo test -p koloda` and `bun run check:changed` pass.
  Commit: Hold a remote tag list the app cannot read (body: `Escapes: 727fd9c7`)
  Depends on: none

- [x] 4. Drop a deleted entity's waiting writes (SYNE-4)
  Goal: a delete, local or applied, removes the `space_schema` rows of the entity and its descendants from `sync_held`.
  - Share the descendant scope of `drop_pending_subtree` (`apply.rs`), and call it from `Capture::delete`
    (`capture.rs`) before the product rows go.
  - Rows the server consumed (`quota`, `schema`, `dependency`) stay; a release drops them as today.
  - Tests in `decks_sync_integration_tests.rs`: with `decks` and `entries` at schema 1, a moved deck with a tagged
    entry leaves nothing in `sync_held` after a local delete, nor after a remote tombstone.
  Constraints: a local delete still leaves pending outbox rows, as the WHY in `Capture::delete` says.
  Done when: `cargo test -p koloda` and `bun run check:changed` pass.
  Commit: Drop a deleted entity's waiting writes (body: `Escapes: 1832b305`)
  Depends on: none

- [x] 5. Keep a space's schemas within what its server reads (SYNP-1, TRI-2)
  Goal: no `write_schema` goes above `kind.spec().schema` of the server binary.
  - `raise_write_schema` (`crates/koloda-server/src/server.rs`) refuses a higher schema, and the message says to
    upgrade the server first.
  - `create_space_db` caps the advertised schema at the server's. The creator then seals at the lower one, as a device
    does in any space below its app (PROTOCOL.md §Schema versions).
  - Docs: PROTOCOL.md §Schema versions, and `write-schema` in `crates/koloda-server/README.md`.
  - Tests in `schema_tests.rs`: `a_raise_goes_up_by_exactly_one_version` expects schema 3 of `decks` to be refused even
    though the device advertised it; the new-space case expects `entries=3` to start at the registry's schema.
  Constraints: `set_write_schema` stays unchecked, since engine tests use it to stand in for a newer server.
  Done when: `cargo test -p koloda-server -p koloda-sync` and `bun run check:changed` pass.
  Commit: Keep a space's schemas within what its server reads (body: `Escapes: 52551085, 026cac52`)
  Depends on: none

- [x] 6. Say why a change waits to upload (SYNC-1, per question 1)
  Goal: the sync status separates changes that wait for the space's operator, and for an app update, from the others.
  - Engine: `held_count` (`outbox.rs`) returns counts by reason. `Status` (`crates/koloda-sync/src/status.rs`),
    `StatusWire` (`crates/koloda-host/src/sync.rs`), and `SyncStatus` (`libs/app/src/lib/sync.ts`) carry
    `heldForSpace` (`space_schema`) and `heldForApp` (`schema`); `held` keeps `quota` and `dependency`.
  - Screens: `useSyncStatusLines` (`libs/settings-react/src/lib/sync/sync-messages.ts`) adds one line for each count
    above 0, shown by `settings-sync-status.tsx` and the phone's `sync-panel.tsx`. "N changes wait to upload" no longer
    counts them. Copy in en and ru says what the user can do: ask whoever runs the server, or update the app.
  - The indicator stays as it is: neither wait stops sync, so it does not need attention.
  - Assistant: `shapeAppInfoOutput` (`libs/ai/src/lib/assistant-tools.ts`) keeps all of them in its total, and names
    the two waits under `problems`.
  - Specs: SYNC.md §Status and the "leave the rest of sync running" list in §When Sync Stops;
    ASSISTANT-DATA-ACCESS.md only if its §Resources line stops being true. Run `bun run gen:help`.
  - Correct the two WHY comments the finding cites.
  - Tests: the counts by reason in `koloda`, the lines in `settings-sync.test.tsx`, and the assistant's output.
  Constraints: no server address or operator command in the copy.
  Done when: `cargo test -p koloda -p koloda-sync -p koloda-host`, the `settings-react`, `ai`, and `mobile` tests, and
  `bun run check:changed` pass.
  Commit: Say why a change waits to upload
  Depends on: 2, 4

- [x] 7. Count a dropped create's cascade the way a delete selects it (SYNP-6)
  Goal: `cascade_counts` and `remove_descendants` in `crates/koloda-server/src/log.rs` fill `temp.cascade` through one
  function, and the counts are read from that table by kind.
  - The counts run on the space's reader, which is opened read-only. SQLite allows temp tables there; confirm it with
    the test first.
  - Remove `LIVE_REVIEW_COUNT` and its line in `heads_index_tests.rs` once nothing reads it.
  - Tests: the drop tests in `drop_tests.rs` keep their counts, for a dropped deck, template, entry, and card create.
    Add the kinds they lack.
  Constraints: no change to what a delete or a drop removes.
  Done when: `cargo test -p koloda-server` and `bun run check:changed` pass.
  Commit: Count a dropped create's cascade the way a delete selects it
  Depends on: none

- [x] 8. Bring the protocol's tables up to date with the code (SYNP-2, SYNP-3, SYNP-4, SYNP-5)
  Goal: in `crates/koloda-sync-proto/PROTOCOL.md`:
  - §Payloads: `typedAnswer` joins the learning groups whose payload is `value`.
  - §Rulings, per question 2: ruling 27 names the `typedAnswer` group beside template layouts.
  - §Errors: `internal` is also `408`, for a body past its deadline; `too_large` also covers a media file past its
    cap and a chunk past 8 MiB.
  - §Quotas: the start of a media upload already under way answers its offset, and its chunks are `507`.
  In `crates/koloda-sync-proto/README.md`, the `payload.rs` line covers every schema this app reads, sealing, and
  resealing.
  Constraints: docs only.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Bring the protocol's tables up to date with the code
  Depends on: none

## Outcome

All thirteen findings are fixed, in the engine, the server, the sync status, or the protocol text.

- A file that forks or re-attaches keeps its pending rows' seqs, so they never meet a held row's seq.
- A held write goes out once its reason is gone: a dependent held after its create was released, and a write held
  for `schema` after the raise was noted, no longer stay in `sync_held`.
- A remote tag list that is not a JSON array of strings holds the lane as a corrupt envelope.
- Deleting an entity, locally or by a remote tombstone, drops its and its descendants' `space_schema` rows.
- The server refuses a raise above the schema it reads, and starts a new space no higher than that.
- The sync status counts changes that wait for the server's operator, and for an app update, apart from the others, on
  desktop and the phone; `get_app_info` names both waits. The indicator is unchanged.
- `drop-envelope` counts its cascade through the same `temp.cascade` query a delete uses.
- PROTOCOL.md covers the `typedAnswer` payload, the `408` and media `too_large` replies, and an upload resumed over
  quota; ruling 27 names `typedAnswer`.
- Known limit, not deferred (question 3): a file that switched devices before this change with rows in `sync_held`
  is not repaired.

Checks: the new tests for items 1 to 5 failed on the old code, and `bun run check:changed` passed on the tip before
Archive.
The agent's self-review found two problems, both fixed in the last commit before Archive; no independent review ran.
No app ran; the checks of the new status lines are handoffs in `tasks/DEFERRED.md`.

Spec: docs/specs/SYNC.md
Review: not run
Change rounds: 0
