# Mirror desync audit fixes, second round

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/FSRS-OPTIMIZER.md, crates/koloda/tests/cases/README.md, agents/TESTING.md, agents/RUST.md, libs/srs/README.md, libs/ai/README.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle every open finding of the second mirror desync audit (`mirror-desync`, MDS) as one task.

- The audit compared the TS/Zod domain with the Rust domain, field by field, and checked how drift between them would
  be caught.
  The first mirror desync audit is `tasks/archive/mirror-desync-audit.md`; none of its five findings came back.
- The report (`mirror-desync` in the audit round of 15-16 Dec 2026) was written at `5137e7bb` (`main`).
- `mobile-rust-host-commands-audit` fixed MDS-3 (`7b1ac07b`); it is listed below.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- the FSRS-7 memory, reschedule, and clipping pins live in one shared file that both the TS and the Rust tests read;
- web refuses to store AI settings whose header names desktop refuses;
- the attachment format and size rows, card and conversation alike, live in `attachments.json`, read by both sides.

Triage checked each finding again at `2ae20197`, where this task branches.
Line numbers below are at `2ae20197`.

The human decided at triage: MDS-2 and MDS-4 are fixed here, and MDS-4 takes in the conversation-attachment sniff and
cap twins, which the report did not name.

The report's verdict: the mirror is healthy.
Every domain type added or changed since the first audit agrees across TS and Rust on names, optionality, defaults,
limits, enum members, and error codes.
What is left is how drift would be caught: test data copied by hand on both sides, and one stored-shape rule web skips.

## Scope

In: MDS-1, MDS-2, MDS-4, and the conversation-attachment twins of the same kind.
Out: nothing else; the report's "considered and not raised" items (the typed-answer sync group at schema 1, deck
`parentId` cases, the accepted divergences) stay as they are.

### Risk

- MDS-1. Risk, Should-fix: the FSRS-7 cross-language pins are hand-copied tables on both sides, not shared cases.
  Decision: fixed by item 1.
  - `crates/koloda/tests/domain/reschedule_tests.rs:54` (`rescheduled_days_match_what_ts_fsrs_gives`, 11 rows)
    copies `RESCHEDULE_CASES` (`libs/srs/src/lib/algorithms-fsrs.test.ts:111`).
  - `crates/koloda/tests/domain/optimizer_replay_tests.rs:51` (`replayed_memory_matches_what_the_scheduler_stores`,
    5 rows) copies `MEMORY_CASES` (`algorithms-fsrs.test.ts:50`).
  - `crates/koloda/tests/domain/optimizer_tests.rs:182` (`current_weights_are_scored_as_the_scheduler_clips_them`)
    mirrors "clips weights to the FSRS-7 bounds" (`algorithms-fsrs.test.ts:172`).
  - The default, custom, and clipped weight vectors are literals on both sides (`reschedule_tests.rs:7-14`,
    `optimizer_replay_tests.rs:8-15`; TS derives them from `DEFAULT_FSRS_ALGORITHM`).
  - Rule: TS-RUST-DOMAIN-MIRRORING (§Rule cases), "Neither side keeps its own copy of a shared row";
    FSRS-OPTIMIZER requires the replay and reschedule test pairs and says to revisit them on a `ts-fsrs` or `fsrs`
    bump.
  - Why it matters: only the TS side runs ts-fsrs. A bump that moves the numbers, with only the TS expectations
    refreshed, leaves the Rust scheduler passing against stale numbers, and the two diverge silently.
  - The rows do not fit the rule-case shape (an input and an accepted, refused, or allowed outcome); they are numbers
    a computation must give.
    `editor-sync-groups.json` is the precedent for a cases file with its own shape, described in the cases README.

- MDS-2. Risk, Later: the TS stored AI-secrets schema skips the header-name rule that Rust storage enforces.
  Decision: fixed by item 2.
  - `libs/ai/src/lib/provider-secrets.ts:150`: the stored `openaiCompatible` arm of `aiSecretsValidation` declares
    `headers: z.record(z.string(), z.string().nullable())` with no name or uniqueness check, while `modelIds` in the
    same arm is validated (`:151`).
  - Rust `validate_for_storage` runs `validate_headers` and `reject_stored_header_values` on the same arm
    (`crates/koloda/src/domain/ai.rs:374-375`).
  - How it shows: the web generic settings write parses `allowedSettings.ai` (`aiSettingsValidation`), whose
    profiles embed `aiSecretsValidation` (`libs/ai/src/lib/settings.ts`), so it can store a header name such as
    `"Bad Name"` or a case-duplicate pair that desktop refuses.
  - Not a gap: the profile add and update paths validate input headers (`inputHeaders`, `provider-secrets.ts:51`).
    Stored header values staying on web is an accepted divergence (the comment at `:149`).
  - Introduced by `ccea368e` (custom headers for OpenAI-compatible profiles).

- MDS-3. Risk, Later: three generated types with TS twins were missing from the type-parity check
  (`DeckSubtreeTotals`, `ResetCardsProgressData`, `ConversationListItem` in
  `libs/native-host/src/lib/generated-types.test.ts`).
  Decision: fixed earlier, by `7b1ac07b` ("Hold every generated twin both ways", task
  `mobile-rust-host-commands-audit`); all three hold both ways at `:333-336` and the `ResetCardsProgressData` pair.

### Improvement

- MDS-4. Improvement, Later: the older attachment sniff and cap rules are hand-copied twin tables.
  Decision: fixed by item 3, with the conversation-attachment twins below.
  - `crates/koloda/tests/domain/attachments_tests.rs:44-181` (`test_sniff_image_mime_by_magic_bytes`,
    `test_sniff_card_media_mime_by_magic_bytes`, `test_card_media_size_caps`, `test_add_attachment_size_cap`) mirrors
    `libs/srs/src/lib/attachments.test.ts:32-119` (`sniffImageMime`, `sniffCardMediaMime`, `getCardMediaSizeError`,
    `addAttachmentSchema`).
  - `test_database_image_rule_refuses_svg` (`attachments_tests.rs:200`) twins "refuses an svg with the format code"
    (`attachments.test.ts:121`).
  - The newer SVG and audio rules are already shared rows (`card-image-svg`, `card-media-audio` in
    `crates/koloda/tests/cases/attachments.json`).
  - Rule: TESTING (§The TS ↔ Rust twin rule) keeps a hand-written twin only for a case the shared files cannot hold.
- Found at triage, same kind: `test_sniff_conversation_attachment_mime` and `test_add_conversation_attachment_caps`
  (`attachments_tests.rs:285`, `:320`) mirror `sniffConversationAttachmentMime` and `addConversationAttachmentSchema`
  (`attachments.test.ts:155`, `:177`).

### Spec violation

None.

### Product decision

None.

### Resolved deferred entries

None.

## Open questions

None.

## Plan

- [x] 1. Share the FSRS-7 scheduler pins between TS and Rust (MDS-1)
  Goal: move the memory, reschedule, and clipping rows, with the weight vectors they use, into
  `crates/koloda/tests/cases/fsrs-scheduler.json`, and have both sides read it.
  The file has its own shape, described in a new section of `crates/koloda/tests/cases/README.md` (like §Editor sync
  groups): named weight vectors; memory cases (weights, grades as ms after a start and a rating, and the stability,
  fast stability, and difficulty stored); reschedule cases (memory, algorithm changes, the fuzz seed's card id and
  reps, days since the last review, and the scheduled days); clipping cases (weight changes and the clipped values).
  TS: `algorithms-fsrs.test.ts` reads the memory and reschedule cases through ts-fsrs, and the clipping cases against
  the scheduler's clipped weights.
  Rust: `reschedule_tests.rs` and `optimizer_replay_tests.rs` read the same cases; `optimizer_tests.rs` checks that
  each clipping case's weights score as their clipped values do.
  Each side keeps its own tolerance (the crate computes in f32, ts-fsrs in f64).
  Update FSRS-OPTIMIZER's two test-pair lines to name the shared file.
  Tests: the test pairs stay; only the copied data goes. Changing one expected number in the file fails both sides.
  Constraints: no change to scheduling or optimizer code; the TS reader lives beside `libs/srs/src/test/rule-cases.ts`.
  Done when: `cargo test -p koloda --test domain`, `bunx nx test @koloda/srs`, and `bun run check:changed` pass.
  Found while implementing: clipping also raises weights 1-3 to at least weight 0, so the initial-stability case
  keeps the Rust test's original weights (1-3 at 100). The Rust clipping check compares optimizer scores, which do
  not tell 49 from 50, so a wrong `clipped` value there fails only on TS, as it did before the move.
  Commit: Share the FSRS-7 scheduler pins between TS and Rust
  Depends on: none

- [x] 2. Check stored header names on web as desktop does (MDS-2)
  Goal: the stored `openaiCompatible` arm of `aiSecretsValidation` checks header names and case-insensitive
  uniqueness, through the same refinement `inputHeaders` runs; values stay nullable.
  Add a `stored-headers` table to `crates/koloda/tests/cases/ai-secrets.json`, with `null` values only (desktop
  refuses stored values, an accepted divergence): valid names accepted, an empty name, a name with a space, and a
  case-duplicate pair refused with `validation.settings-ai.providers.headers`.
  TS runs it on `aiSecretsValidation`; Rust on `validate_for_storage`.
  Tests: the new table; it fails on TS before the change.
  Constraints: a stored web row with a bad header name now fails its read, as web fails any row outside the rules;
  only the generic settings write could have stored one.
  Done when: `bunx nx test @koloda/ai`, `cargo test -p koloda --test domain`, and `bun run check:changed` pass.
  Commit: Check stored header names on web as desktop does (body: `Escapes: ccea368e`)
  Depends on: none

- [x] 3. Share the attachment format and size rows (MDS-4)
  Goal: move the image sniff, card-media sniff, card-media size, database-image cap and SVG, conversation-attachment
  sniff, and conversation-attachment cap rows into tables in `crates/koloda/tests/cases/attachments.json`, and drop
  the copied tests named under MDS-4 on both sides.
  Rows use the `card-media-audio` shape: hex input, `{ "accepted": true, "stored": <mime> }` or the error code.
  A cap row's input names a hex prefix, a length, and a fill byte, so the file stays small; the README describes
  that input.
  Rust runs the rows through the validators (`validate`, `validate_card_media`, `validate_for_conversation`,
  `card_media_size_error`); TS through the matching schemas and sniffers.
  Keep the WHY that the caps are literals, not the constants, in the README or the tests.
  Tests: every dropped row is in a table; tests that are not twins stay.
  Constraints: no change to attachment code. A row the sides answer differently stops the item and goes to the human.
  Done when: `cargo test -p koloda --test domain`, `bunx nx test @koloda/srs`, and `bun run check:changed` pass.
  Commit: Share the attachment format and size rows between TS and Rust
  Depends on: none

## Outcome

Every open finding of the audit is fixed here; MDS-3 was fixed earlier, in `mobile-rust-host-commands-audit`.

- The FSRS-7 memory, reschedule, and clipping pins live in `crates/koloda/tests/cases/fsrs-scheduler.json`, read by
  the TS test and the three Rust tests; the cases README and FSRS-OPTIMIZER describe and name it.
  The Rust clipping check compares optimizer scores, which do not tell 49 from 50, so a wrong `clipped` value fails
  only on TS, as before.
- Web's stored AI-settings schema checks header names and case-insensitive uniqueness, as desktop storage does; the
  shared `stored-headers` table in `ai-secrets.json` pins it on both sides.
- The database-image, card-media, card-media size, and conversation-attachment rows live in `attachments.json`, read
  by both sides; the hand-copied twins are gone. A wrong row in each table failed both sides.

Left for later: nothing.

Spec: none — test data, and a stored-shape check the forms already enforced
Review: not run
Change rounds: 0
