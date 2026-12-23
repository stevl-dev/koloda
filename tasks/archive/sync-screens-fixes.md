# Sync screens and "only the desktop syncs" fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/SYNC.md, docs/specs/ASSISTANT-DATA-ACCESS.md, agents/ASSISTANT-MAP.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/MOBILE-HOST.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, crates/koloda-sync-proto/PROTOCOL.md, apps/mobile/README.md, libs/settings-react/README.md, libs/native-host/README.md, agents/RUST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/I18N.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle the open findings about the sync screens, and the docs that say only the desktop syncs, from the audit round of
15-21 Dec 2026.

- The nine findings (SYNC-2 to SYNC-8, I18N-2, GCE-1) come from `tmp/audits/koloda-audit-2026-12-15-combined.md`,
  area 7.
  The SYNC findings were audited at `ac6d759b`, I18N-2 and GCE-1 at `51e2765a`.
  SYNC-8 repeats I18N-2, and SYNC-5 repeats GCE-1.
- Triage read the cited code again at `65b892f7`, where this task branches; all nine still hold.
  No test has reproduced any of them.
- FOUND-1 was found during that triage, beside I18N-2.
- Line numbers below are at `65b892f7`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- whenever the phone says sync needs attention, Settings → Sync on the phone says why;
- the status, on desktop and phone, and the assistant count waiting files as files, not images;
- the phone's join form refuses a name the server would refuse, and says the limit;
- the phone's join preview shows a space's size as the desktop does;
- no guide or spec says that only the desktop syncs, or that a phone adds no data.

## Scope

In: every finding below.
Out:

- the other areas of the audit round;
- creating a space on the phone, which SYNC.md §Platform Availability leaves out;
- the Rust names that say "image" for every file (`koloda_sync::images`, `ImageDownloads`), which no user sees.

### Should-fix

- SYNC-2. Product decision, Should-fix: the phone says sync needs attention for a held change or a full space, then
  shows nothing about it.
  Decision: fixed by item 1, per questions 1 and 2.
  - The Settings tab's dot and the Sync row (`apps/mobile/src/components/use-sync-indicator.ts`) use
    `needsSyncAttention`, which is true for `hold !== null` or `isOverQuota`
    (`libs/settings-react/src/lib/sync/sync-rules.ts`).
  - `apps/mobile/src/components/sync-panel.tsx` reads neither, so an idle device shows "Up to date".
  - SYNC.md §Platform Availability says both: the dot follows §Status's rule, and the status "does not show unreadable
    changes, a full space, or changes waiting for the server's clock".
  - A change held for an app update is fixed only by updating the app, and nothing on the phone says so.
- SYNC-3. Spec violation, Should-fix: SYNC.md says a phone adds no data itself, and it does.
  Decision: fixed by item 5.
  - §Platform Availability: "A phone adds no data itself, so it has data of its own only after it left a space."
  - The phone adds decks (`apps/mobile/src/components/add-deck.tsx`), cards (`add-card.tsx`), templates, and presets.
    So a phone used on its own gets the Add or Replace choice the first time it joins.
  - The spec is the assistant's help, so the assistant repeats it.
- SYNC-4. Risk, Should-fix: the TypeScript mirror of the sync kinds lacks `entries`.
  Decision: fixed by item 6.
  - `SyncKind` (`libs/native-host/src/lib/sync-events.ts:4-11`) lists seven kinds and says it mirrors `Kind::as_wire`,
    which has eight, `entries` first (`crates/koloda-sync-proto/src/registry.rs`).
  - It works today because `DataKind` has `entries` (`libs/core-react/src/lib/cache-refresh.ts`) and both apps pass the
    list through. An exhaustive switch over `SyncKind` would miss entries.
- I18N-2, SYNC-8. Spec violation, Should-fix: the status says "images" for counts that include audio and video.
  Decision: fixed by item 2.
  - `transfer_counts` counts the whole attachment queue (`crates/koloda/src/repo/sync/attachments.rs`).
  - The desktop and the phone both show `settings.sync.uploads` "# images wait to upload" and `settings.sync.fetches`
    "# images wait to download" (`libs/settings-react/locales`), and Russian says "изображение".
  - SYNC.md §Status says "how many images wait to upload", while §Platform Availability says audio and video "count
    among the downloads the status shows".
  - `Status::uploads` in `crates/koloda-sync/src/status.rs` is documented as "Images waiting to go up or come down".
  - SYNC.md §What it is and §Relationships also list only images among what syncs.
- FOUND-1. Spec violation, Should-fix: the assistant gets the same counts as images.
  Decision: fixed by item 2.
  - `get_app_info` returns `imagesWaitingToUpload` and `imagesWaitingToDownload`
    (`libs/ai/src/lib/assistant-tools.ts:274-275`, `:748-749`), and its description says "how many changes and images
    wait" (`:561`), as ASSISTANT-DATA-ACCESS.md §Resources does.
- GCE-1, SYNC-5. Risk, Should-fix: the guides still say only the desktop syncs.
  Decision: fixed by item 7.
  - `agents/DB.md:25` "Only the desktop store writes them"; `agents/INDEX.md:81` "joining and leaving a space (desktop
    only)"; `libs/app/README.md:34` "only the desktop syncs"; `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md:69`
    "Desktop repos write sync bookkeeping".
  - Triage found the same claim in `libs/settings-react/README.md:27` "Sync (desktop only)",
    `crates/koloda-sync-proto/PROTOCOL.md:7` "the desktop app now, React Native later",
    `crates/koloda/src/repo/sync/README.md:3` "in the desktop crate", `docs/decisions/CACHE-REFRESH.md:11`
    "Desktop sync refreshes", and `libs/core-react/README.md:22` "which desktop sync".
  - The phone runs the same engine (`apps/mobile/src-rust/src/sync.rs`).
  - A phone sync change routed by the INDEX row gets neither `apps/mobile/README.md` nor MOBILE-HOST.md.

### Later

- SYNC-6. Spec violation, Later: the phone's join form does not apply the name rule.
  Decision: fixed by item 3.
  - `apps/mobile/src/components/join-space.tsx` checks only that each field is filled.
  - The server refuses a name over 100 characters (`checked_name` in `crates/koloda-server/src/spaces.rs`), and the
    phone then says "The sync server reported an error".
  - The desktop checks `joinSchema` (`libs/settings-react/src/lib/sync/sync-forms.ts`) and says the limit.
    SYNC.md §Creating a Space: "Each name has 1 to 100 characters, without surrounding spaces."
- SYNC-7. Improvement, Later: the phone's join preview formats the size itself, and it differs from the desktop's.
  Decision: fixed by item 4.
  - `join-space.tsx` shows `(bytes / 1_000_000).toFixed(1)` with "MB". A 2.5 GB space reads "2500.0 MB", and Russian
    gets a dot for a decimal comma.
  - `useFormatBytes` (`libs/settings-react/src/lib/sync/sync-messages.ts`) handles both, and the DOM-free `sync-status`
    entry the phone imports already exports it.

## Open questions

- [x] 1. SYNC-2: show the held change and the full space on the phone's Sync screen, or leave them out of its attention
  dot? — Show them, in the desktop's words. Without the dot, a phone that has stopped getting changes until the app is
  updated would say nothing at all.
- [x] 2. SYNC-2: also show on the phone that changes wait for the server's clock? — Yes. It is one more line from the
  same place, and the phone's status then has no gaps left to document.

## Plan

- [x] 1. Show on the phone why sync needs attention (SYNC-2)
  Goal: the phone's Sync screen shows a held change, a full space, and changes that wait for the server's clock, in the
  desktop's words.
  - One hook in `libs/settings-react/src/lib/sync/sync-messages.ts` gives the texts from a `SyncStatus`, and
    `settings-sync-problems.tsx` and `sync-panel.tsx` both use it. The `drop-envelope` command of a damaged change comes
    from there too; on the phone its text can be selected.
  - SYNC.md §Platform Availability drops the sentence about what the phone's status leaves out.
    Run `bun run gen:help`.
  - `apps/mobile/README.md` §Device checks gains one for a full space.
  - Tests in `sync-panel.test.tsx`: an idle phone with each of a held update, a damaged change, a full space, and a
    clock wait shows its text.
  Constraints: the desktop shows what it showed; no new message ids unless a text cannot be reused; the `sync-status`
  entry stays DOM-free.
  Done when: the new tests fail on the old code, and `bun run check:changed` passes.
  Commit: Show on the phone why sync needs attention
  Depends on: none

- [x] 2. Count files that wait to sync as files (I18N-2, SYNC-8, FOUND-1)
  Goal: `settings.sync.uploads` and `settings.sync.fetches` say "file" and "files", and "файл" in Russian.
  - `get_app_info` returns `filesWaitingToUpload` and `filesWaitingToDownload`, and its description says that files are
    images, audio, and video.
  - SYNC.md §What it is, §Relationships, and §Status, and ASSISTANT-DATA-ACCESS.md §Resources, say the same.
    Run `bun run gen:help`.
  - The doc comment on `Status::uploads` in `crates/koloda-sync/src/status.rs` says files.
  Constraints: "Download images" and its choices keep their wording, since that setting is about images; compile the
  catalogs of all three apps; no wire field changes.
  Done when: `sync-panel.test.tsx` and `assistant-tool-executor.test.ts` cover the new words, and
  `bun run check:changed` passes.
  Commit: Count files that wait to sync as files
  Depends on: 1

- [x] 3. Check the device name before joining on the phone (SYNC-6)
  Goal: `JoinSpace` checks its fields with `joinSchema` before the preview, shows the message for each field that fails,
  the limit included, and sends the parsed values to the preview and the join.
  - The `sync-status` entry exports `joinSchema`.
  - Tests in `join-space.test.tsx`: a name of 101 characters shows the limit and calls no preview; a name with spaces
    around it joins without them.
  Constraints: the rule stays in `sync-forms.ts`; the server's own check does not change.
  Done when: the new tests fail on the old code, and `bun run check:changed` passes.
  Commit: Check the device name before joining on the phone
  Depends on: none

- [x] 4. Show a space's size on the phone as the desktop does (SYNC-7)
  Goal: the join preview formats the size with `useFormatBytes`, and `mobile.sync.preview-size` takes the formatted
  size in place of megabytes, in English and Russian.
  - Test in `join-space.test.tsx`: a 2.5 GB space reads in gigabytes.
  Constraints: `join-space.tsx` and the phone's catalogs only.
  Done when: the new test fails on the old code, and `bun run check:changed` passes.
  Commit: Show a space's size on the phone as the desktop does
  Depends on: 3

- [x] 5. Say that a phone can have data of its own before it joins (SYNC-3)
  Goal: SYNC.md §Platform Availability keeps "a phone with data of its own chooses as §Add or Replace says" and drops
  the sentence after it. Run `bun run gen:help`.
  Constraints: no code changes; joining already offers the choice.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Say that a phone can have data of its own before it joins
  Depends on: 1

- [x] 6. Add entries to the sync kinds in TypeScript (SYNC-4)
  Goal: `SyncKind` lists `entries`, so it names every kind `Kind::as_wire` does.
  Constraints: `libs/native-host/src/lib/sync-events.ts` only; behavior does not change.
  Done when: `bun run check:changed` passes.
  Commit: Add entries to the sync kinds in TypeScript
  Depends on: none

- [x] 7. Say that the phone syncs too in the guides (GCE-1, SYNC-5)
  Goal: the nine lines GCE-1 lists say "native hosts", or name the desktop and the phone.
  - The `agents/INDEX.md` row for sync screens drops "(desktop only)" and adds `apps/mobile/README.md` and
    `docs/decisions/MOBILE-HOST.md` for the phone's screen.
  - `libs/settings-react/README.md` says which part of `sync/` the phone uses, through the `sync-status` entry.
  Constraints: docs only; statements that are true only of the desktop stay, such as the first-run join and
  `syncQueriesAtom`.
  Done when: `bun run check:docs` passes.
  Commit: Say that the phone syncs too in the guides
  Depends on: 3

Item 1 fixes a bug that `488f5f0d` brought, and items 3 and 4 ones that `1b636e05` brought.
Item 2's is `490b539a`, item 5's `39f253be`, and item 6's `fd889936`.
Their commits carry `Escapes:`.

## Outcome

All ten findings are fixed.

- The phone's Sync screen shows a change the app cannot read, a full space, and changes that wait for the server's
  clock, in the desktop's words, from `useSyncProblems` in `libs/settings-react/src/lib/sync/sync-messages.ts`.
  For a damaged change it also shows the command that drops it, as text the user can select.
- The status on desktop and phone, and the assistant's `get_app_info`, count waiting files, not images.
- The phone's join form checks `joinSchema` before the preview, says the name's limit, and sends trimmed values.
- The phone's join preview formats the size with `useFormatBytes`.
- SYNC.md no longer says that a phone adds no data itself.
- `SyncKind` in `@koloda/native-host` lists `entries`.
- The guides, READMEs, and decisions that said or implied that only the desktop syncs now name the phone or the native
  hosts.

Checks: the steps of `bun run check:changed` passed on the tip before Archive.
The new or changed tests for items 1 to 4 failed on the old code; items 5 to 7 have no tests of their own.
No app, e2e suite, or phone ran; those checks are a handoff in `tasks/DEFERRED.md`.
The agent's self-review found one overlong README line, now wrapped; no independent review ran.

Spec: docs/specs/ASSISTANT-DATA-ACCESS.md, docs/specs/SYNC.md
Review: not run
Change rounds: 0
