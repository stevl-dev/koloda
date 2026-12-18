# Media audit fixes, second round

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/MEDIA.md, docs/specs/CARDS.md, docs/decisions/MEDIA-STORAGE.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/HOST-COMMANDS.md, docs/decisions/MOBILE-HOST.md, docs/decisions/CACHE-REFRESH.md, agents/RUST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/DECISIONS.md, agents/MARKDOWN.md, apps/electron/README.md, apps/electron/IPC.md, apps/mobile/README.md, crates/koloda-host/README.md, libs/native-host/README.md
Flow: local

## Intent

Settle every finding of the second media audit as one task.

- The audit covered the behavior owned by `docs/specs/MEDIA.md` and the storage rules in
  `docs/decisions/MEDIA-STORAGE.md`, on web, desktop, and the phone.
  How media moves between devices was out of its scope.
- The audit report (`media` in the audit round of 15-16 Dec 2026) was written at `5137e7bb` (`main`).
- Findings of other audits in that round that are the same defect, or that live in the same lines, are taken here
  too, so the later tasks for those areas skip them as fixed here.
  They are `host-commands` HOST-1, HOST-3, and HOST-9; `mobile-rust` MOBR-1 and MOBR-2;
  `mobile-app` MOB-3 and MOB-7; and `cards` CARD-5.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- card images, audio, and video can be added on the Windows desktop build;
- a download resumed after a restart is not lost to the startup sweep;
- the phone sweeps card media, reads card files through the shared data command, and shows card media as alt text
  in the assistant;
- the format and size errors tell the truth on each host, and paste takes the same files drop takes;
- IPC.md, MEDIA-STORAGE.md, and the media comments and READMEs say what the code does.

Triage checked each finding again at `394369e4`, where this task branches.
Since `5137e7bb`, `card-variants` and `card-tags` landed; of the cited files, `deck-cards.tsx`, `queries.ts`,
`facade_tests.rs`, `commands.rs`, `CARDS.md`, `MEDIA.md`, and the message catalogs changed for other reasons.
Every finding holds.
Line numbers below are at `394369e4`.

The report's verdict: the media area is in good shape for how much shipped.
Format rules are exact TS ↔ Rust twins on shared cases, and SVG safety holds on every renderer read.
What matters most is MEDIA-1 (Windows), MEDIA-2 (a resumed download lost to the sweep), and the phone's gaps.

## Scope

In: every finding below.
Out:

- ASSISTANT-MESSAGES.md §Attaching Files says assistant images take the formats and size of card images, which
  no longer holds since SVG and file-backed card images; the report left it for the assistant audit.
- The phone's SVG sizing (`card-image.tsx:50`) is the open deferred handoff from `card-svg-images`, question 3.
- The media device-check handoffs in `tasks/DEFERRED.md` (desktop audio formats and SVG; phone audio formats and
  images from the media folder) stay; this task adds its own checks to the report for the human.
  At Archive, the phone entry's Evidence ("the UniFFI façade's `attachment_file` changed") is updated for item 4.

Entries use the report's numbers; findings taken from other audits keep their own.

### Risk

- MEDIA-1. Risk, Must-fix: placing a media file syncs its folder in a way Windows refuses.
  Decision: fixed by item 1.
  - `crates/koloda/src/repo/attachment_bytes.rs:164-168`: `place` renames the staged file, then runs
    `File::open(dir)?.sync_all()?`.
  - `place` runs on every add, re-add, and synced store (`crates/koloda/src/repo/attachments.rs:134`, through
    `insert_attachment`).
  - On Windows `sync_all` is `FlushFileBuffers`, which needs write access; `File::open` opens the folder read-only,
    so the flush fails with access denied and the add fails with `db.add`.
  - The desktop ships for Windows (`apps/electron/electron-builder.yml`, NSIS); CI runs only on `ubuntu-latest`.
  - Unconfirmed: needs a Windows run of `cargo test -p koloda --test integration attachment`.
- MEDIA-2. Risk, Should-fix: the startup sweep can delete a download that is resuming, and the fetch is then
  dropped for good.
  Decision: fixed by item 2.
  - `sweep_orphans` removes every `.part` older than the cutoff, a download's `.<id>.part` included
    (`attachment_bytes.rs:200-229`).
    Its INVARIANT (`:198-199`) relies on the database lock, but downloads are written without it:
    `fetched_len` and `store_fetched_run` call `download_len` and `write_download` directly
    (`crates/koloda/src/repo/sync/attachments.rs:343-354`).
  - A video download stops when the app quits; a day later the engine reads the part's length N, the launch sweep
    (`libs/app-react/src/lib/hooks/use-attachment-sweep.ts`) removes it, and `write_download` recreates it with N
    zero bytes before the next run.
    The file fails its hash, `store_fetched_file` drops the fetch (`sync/attachments.rs:358-380`), and nothing
    queues it again until the card is edited somewhere (`repo/sync/apply.rs:484`, `:678`).
  - Unconfirmed: no test forces the interleaving.

### Spec violation

- MEDIA-3. Spec violation, Should-fix: the phone's assistant shows card images and players.
  Decision: fixed by item 6.
  - MEDIA.md §Where Media Shows (line 147): "In assistant messages, it shows its alt text."
  - The phone renders replies and reasoning rows with `CardMarkdown`
    (`apps/mobile/src/components/assistant-chat.tsx:345`, `apps/mobile/src/components/run-activity.tsx:42`),
    which turns every `attachment:` reference into `CardAttachment` (`apps/mobile/src/cards/card-markdown.tsx:156-171`):
    an image, a player, and a download request for a missing image.
  - Desktop and web render replies through `markdownToHtml` without `shouldKeepAttachmentImages`, which shows the
    alt text (`libs/assistant-react/src/lib/ui/assistant-markdown.tsx`, `libs/srs/src/lib/markdown.ts`).
- MEDIA-4. Spec violation, Should-fix: on desktop, the format error names raster images alone.
  Decision: fixed by item 8 (one message, question 1).
  - MEDIA.md §Formats and Size (lines 87-124): desktop takes SVG, seven audio and three video formats;
    "The error says whether the format is not accepted or the file is too large."
  - `validation.attachments.format` reads "Only PNG, JPEG, GIF, WebP, and AVIF images are supported"
    (`libs/app/locales/en/messages.po:537-538`, Russian likewise).
  - On desktop it answers an MKV or AVI (`libs/core-react/src/lib/card-files.ts:58`), an SVG without the namespace,
    a folder (`apps/electron/src/media-ipc.ts:151`), and a link to a non-image (`repo/attachments.rs:58-60`).
- MEDIA-5. Spec violation, Should-fix: IPC.md's media channels disagree with main.
  Decision: fixed by item 12.
  - `apps/electron/IPC.md:87`: an embed past the cap fails with `validation.attachments.too-large`; main throws
    `validation.attachments.image-too-large` (`media-ipc.ts:61`), pinned by `media-ipc.test.ts`.
  - `IPC.md:91`: `cmd_add_media_file` adds "a card's audio or video file"; since `ec8399ed` every desktop card file,
    images included, goes through it (`apps/electron-react/src/app/media-files.ts`, `card-files.ts:51-63`).
  - §Media Scheme (`IPC.md:103-117`) leaves out `Content-Security-Policy: sandbox` (`media-protocol.ts:55-57`), the
    header the SVG safety argument rests on.
- MEDIA-6 (= HOST-3, MOB-3). Spec violation, Should-fix: the phone never sweeps card media.
  Decision: fixed by item 5.
  - MEDIA.md §Cleanup; MEDIA-STORAGE.md §Ruling ("the sweep removes a file … which covers a crash") and §Why.
  - `git grep -n 'sweep_attachments\|sweepAttachmentsMutation' -- apps/mobile` finds nothing at `394369e4`.
    `apps/mobile/src/host/use-conversation-file-sweep.ts:13-25` sweeps conversation files alone, and `MobileQueries`
    (`apps/mobile/src/host/queries.ts:49-99`) does not pick `sweepAttachmentsMutation`.
  - Every kind is a file since `card-images-in-files`, with caps up to 500 MiB, so the phone's media folder only
    grows: rows and files of cards deleted elsewhere stay, and staged files a crash leaves are never collected.
- MEDIA-8 (= CARD-5). Spec violation, Later: the phone's card list shows the image symbol for audio and video.
  Decision: fixed by item 7 (per kind, question 2).
  - CARDS.md §Mobile App (lines 226-227): each card shows its fields "as §Table View shows a field", which is an
    icon of its kind (MEDIA.md §Where Media Shows, line 145); the next line says only "A card image shows as an image
    symbol".
  - `apps/mobile/src/components/deck-cards.tsx:217-221` maps every attachment mark to "🖼️".
- MEDIA-9. Spec violation, Later: on web, a large audio or video file shows the cap error instead of "needs the
  desktop app".
  Decision: fixed by item 9.
  - MEDIA.md §Audio and Video (lines 66-67).
  - `card-files.ts:59-61` checks the kind's cap before the host, so on web an MP3 over 100 MB shows
    "Audio can't be larger than 100 MB", a limit web never offers.
- MEDIA-10. Spec violation, Later: a pasted file is chosen by its declared type, not its contents.
  Decision: fixed by item 10.
  - MEDIA.md §Formats and Size (line 114): "The format is recognized from the file's contents, never from its name."
  - `handlePaste` takes only `getCardFiles(event.clipboardData.files)`
    (`libs/srs-react/src/lib/cards/card-content-text-area.tsx:142-143`), which keeps files typed `image/`, `audio/`,
    or `video/` (`card-files.ts:25-27`).
    Drop keeps untyped files and sniffs them (`card-files.ts:29-41`, `card-content-text-area.tsx:196`); paste does not.
  - Unconfirmed in a running app.
- MEDIA-11. Spec violation, Later: MEDIA-STORAGE.md's Ruling no longer says who reads the bytes, or when the file
  is placed.
  Decision: fixed by item 12.
  - `docs/decisions/MEDIA-STORAGE.md:22-23` and `:49`: the byte-store modules are "the only code that reads or
    writes attachment bytes"; desktop main streams the stored file (`media-protocol.ts`), and the phone's image view
    and players open it by path (`apps/mobile/src/cards/card-image.tsx`, `card-media.tsx`).
  - `:25`: a file is "renamed to its id before its row is inserted"; `insert_attachment` inserts the row, then
    renames, inside the transaction (`repo/attachments.rs:106-134`).
    The guarantee (no committed row without its file) holds; the stated order does not.
- MOBR-1 (= HOST-1, MEDIA-7). Spec violation, Should-fix: the phone's façade keeps an `attachment_file` export that
  duplicates the `get_attachment_file` data command.
  Decision: fixed by item 4.
  - `apps/mobile/src-rust/src/lib.rs:71-74`, `:339-341` call `repo::attachments::attachment_file_path`;
    `crates/koloda-host/src/commands.rs` lists `get_attachment_file`, main-only, with the same path plus the mime,
    and the phone may call main-only commands.
  - HOST-COMMANDS.md §Ruling: a host keeps its own code only for what is not a repo call; §Rejected designs:
    "No per-command NAPI method or UniFFI export".
  - The export lost its host-side logic (a cache copy) in `f184e92f`.
  - Callers: `apps/mobile/src/host/queries.ts:296-300`, the stub in `apps/mobile/src/test/fake-facade.ts:24`, the
    test fakes in `card-markdown.test.tsx` and `card-media.test.tsx`, and `tests/facade_tests.rs:270-304`.
- MOBR-2. Spec violation, Should-fix: the phone's README says card images load from a cache the façade writes.
  Decision: fixed by item 4.
  - `apps/mobile/README.md:19`; the cache went in `f184e92f`, and every kind loads from its stored file.
  - The same stale claim is in the WHY at `apps/mobile/src/host/queries.ts:100-101`.

### Improvement

- MEDIA-12. Improvement, Later: a large card file stalls every desktop data command while it is copied.
  Decision: fixed by item 3.
  - The addon runs every data command on one FIFO worker (`apps/electron/src-rust/src/lib.rs:88-153`).
    `add_attachment_file` copies and fsyncs the whole file there (`repo/attachments.rs:65-78`,
    `attachment_bytes.rs:81-112`), up to 500 MiB.
  - Every command queued meanwhile waits, from every window, including the `get_attachment_file` lookup behind each
    `koloda-media://` image and player.
  - MEDIA-STORAGE.md §Why moved staging out of the transaction for this reason, but the worker serializes it anyway.
- MEDIA-13. Improvement, Later: stale comments and README lines about media.
  Decision: fixed by item 12.
  - `crates/koloda/src/app/db.rs:28`: "The folder that holds card audio and video"; it holds every kind.
  - `libs/db-sqlite/src/lib/attachment-bytes.ts:88`: "A file store replaces this module" reads as a plan; the web
    host keeps its bytes table.
  - `apps/electron-react/README.md:35` names `src/app/base64.ts`, which does not exist; `media-files.ts` is not listed.
  - `apps/electron/README.md:43`: media IPC "fetches a pasted image URL"; it also takes card files by path and in runs,
    and the media scheme (`src/media-protocol.ts`) has no line.
  - The fifth line in the report, `apps/mobile/src/host/queries.ts:100-101`, goes with MOBR-2.
- MEDIA-14. Improvement, Later: `getConversationAttachmentBytesError` is exported with no outside consumer.
  Decision: fixed by item 11.
  - `libs/srs/src/index.ts:38`; `git grep -n getConversationAttachmentBytesError` finds only the index and
    `libs/srs/src/lib/attachments.ts:97-99`.
  - Rule: `agents/BACKWARDS-COMPATIBILITY.md`.
- MOB-7. Improvement, Later: the phone builds the `attachment_file` query key by hand, outside `queryKeys`.
  Decision: fixed by item 4.
  - `apps/mobile/src/host/queries.ts:298` and `apps/mobile/src/host/sync-events.ts:18` build `["attachment_file", id]`.
  - CACHE-REFRESH.md §Applies when expects keys in `queryKeys` (`libs/core-react/src/lib/query-keys.ts:34-40`).
- HOST-9. Improvement, Later: orientation docs lag the media changes.
  Decision: fixed by item 12.
  - `crates/koloda-host/src/wire.rs:32` documents `AttachmentFile` as "A stored audio or video file"; desktop serves
    images through `get_attachment_file` too.
  - `libs/native-host/README.md:8` says `apps/electron` uses the package "for its types", but `data-ipc.ts` imports
    the value `RENDERER_COMMANDS`; the map omits `src/lib/base64.ts`.

### Product decision

None.

## Open questions

- [x] 1. MEDIA-4: how should the format error read? — one message that names no formats, on every host.
  No new code and no Rust twin; a desktop-only code naming images, audio, and video was the other way.
- [x] 2. MEDIA-8: should the phone's list show a symbol per media kind, or should CARDS.md say it shows one?
  — per kind, from one `get_attachments` read per list, as desktop's `useAttachmentKinds` does.
- [x] 3. MEDIA-1: can the human run the desktop on Windows to confirm the failure and the fix? — no.
  Item 1 lands on reasoning alone.
  The Archive commit adds the Windows check to `tasks/DEFERRED.md` as a handoff.

## Plan

- [x] 1. Sync the media folder only on Unix (MEDIA-1)
  Goal: in `crates/koloda/src/repo/attachment_bytes.rs` `place`, run the folder's `sync_all` under `#[cfg(unix)]`
  only, with a WORKAROUND comment: Windows refuses `FlushFileBuffers` on a folder opened read-only, and the rename
  is durable enough on NTFS for a file the sweep and a re-add can restore.
  Constraints: `place` only; no change to staging or to `write_download`'s file sync.
  Done when: `cargo test -p koloda --test integration attachment` and `cargo clippy -p koloda` pass.
  No Windows machine is available (question 3); the Windows check becomes a handoff at Archive.
  Commit: Sync the media folder only on Unix
  Depends on: none

- [x] 2. Keep a download with a queued fetch out of the media sweep (MEDIA-2)
  Goal: in `sweep_orphans` (`attachment_bytes.rs:200-229`), keep a `.<id>.part` download file whose id has a fetch
  row in `sync_attachment_queue`, checked by one query under the lock the sweep already holds.
  A staging `.<uuid>.part`, and a download part with no queued fetch, still go past the cutoff.
  Rewrite the INVARIANT at `:198-199` to say why a download part is kept, since downloads are written without the
  lock (`repo/sync/attachments.rs:343-354`).
  Add an integration test in `crates/koloda/tests/integration/attachment_files_integration_tests.rs` beside
  `the_sweep_removes_unreferenced_files_and_orphans_past_its_cutoff`: an aged download part with a queued fetch
  survives the sweep; one with no fetch is removed.
  Update MEDIA-STORAGE.md §Ruling's sentence on staged files to say a download under way is kept.
  Constraints: no change to the sync engine or to `drop_fetch`; the queue's table and direction column as they are.
  Done when: the new test fails without the change and passes with it; `cargo test -p koloda` passes.
  Commit: Keep a download with a queued fetch out of the media sweep
  Depends on: none

- [x] 3. Add card files on a desktop worker of their own (MEDIA-12)
  Goal: in `apps/electron/src-rust/src/lib.rs`, queue the `add_attachment_file` and `add_attachment` data commands
  on a fourth FIFO worker (`koloda-media`, over a clone of `Database`, as the sync and optimizer hosts get one),
  so a copy of up to 500 MiB no longer holds every other window's data commands.
  `call` stays the one method; it picks the worker by command name.
  Staging takes no lock, and the insert takes the `Database` mutex as before.
  Update the worker INVARIANT and WHY at `:88-94` and in `call`: reads after an add are ordered by the caller,
  which awaits the add before saving the card that names it (the editor holds the field meanwhile).
  Update `apps/electron/README.md` or `docs/decisions/HOST-COMMANDS.md` where either says every command runs on the
  database worker.
  Constraints: the desktop addon only; the phone façade keeps its one worker.
  Done when: `cargo test` and `cargo clippy` for the addon crate pass, and `bun run check:changed` passes;
  the human checks that cards and images keep loading in a second window while a large video is added.
  Commit: Add card files on a desktop worker of their own
  Depends on: none

- [x] 4. Read the phone's card files through `get_attachment_file` (MOBR-1, HOST-1, MEDIA-7, MOBR-2, MOB-7)
  Goal: `getAttachmentFileQuery` in `apps/mobile/src/host/queries.ts:296-300` calls
  `command(facade, "get_attachment_file", { id })` and returns `file?.path ?? null`.
  Add an `attachments.file(id)` key to `queryKeys` (`libs/core-react/src/lib/query-keys.ts`) and use it there and in
  `apps/mobile/src/host/sync-events.ts:18`.
  Delete the façade's `attachment_file` export and helper (`apps/mobile/src-rust/src/lib.rs:71-74`, `:339-341`),
  its test (`tests/facade_tests.rs:270-304`), the `attachmentFile` stub in `apps/mobile/src/test/fake-facade.ts`,
  and move the test fakes in `card-markdown.test.tsx` and `card-media.test.tsx` onto the `dispatch` fake.
  Move the `../../etc` case into `crates/koloda-host/tests/dispatch.rs` beside the `get_attachment_file` test if no
  test there covers it; the missing-id case is covered already.
  Regenerate the bindings (`bunx nx run @koloda/mobile-native:bindings`) and commit the generated TS.
  Rewrite `apps/mobile/README.md:19-20` as one line: card images, audio, and video load from their stored files
  beside the database, read through the data command; fix the WHY at `queries.ts:100-101` likewise.
  Constraints: no change to `get_attachment_file` itself; the image download request stays as it is.
  Done when: `git grep -n 'attachmentFile\|"attachment_file"' -- apps/mobile` finds nothing but generated code that
  no longer has it; the phone's Jest suites and `cargo test` for `koloda-mobile` and `koloda-host` pass.
  Commit: Read the phone's card files through get_attachment_file
  Depends on: none

- [x] 5. Sweep card media on the phone (MEDIA-6, HOST-3, MOB-3)
  Goal: add `sweepAttachmentsMutation` to `MobileQueries` over `command(facade, "sweep_attachments", data)`, and run it
  once per app session beside the conversation sweep in `apps/mobile/src/host/use-conversation-file-sweep.ts`, with
  the same 24-hour grace as `libs/app-react/src/lib/hooks/use-attachment-sweep.ts`.
  Name the hook for both sweeps; keep one grace constant on the phone, with a WHY for card media (a file inserted
  into a card not saved yet) beside the conversation one.
  Add a Jest test that both sweeps run once with the cutoff, and not again on a remount.
  Constraints: the phone only; the shared hook in `libs/app-react` stays desktop and web's.
  Done when: the new test passes; `git grep -n sweep_attachments -- apps/mobile` finds the call.
  Commit: Sweep card media on the phone
  Depends on: none

- [x] 6. Show card media as alt text in the phone's assistant (MEDIA-3)
  Goal: give `CardMarkdown` (`apps/mobile/src/cards/card-markdown.tsx`) an option that renders an `attachment:`
  reference as its alt text in the text run, as `markdownToHtml` does without `shouldKeepAttachmentImages`.
  Pass it from `assistant-chat.tsx:345` and `run-activity.tsx:42`.
  Add a `card-markdown.test.tsx` case: with the option, a reference shows its alt text and asks for no file.
  Constraints: card previews and lessons keep images and players.
  Done when: the new case passes with the phone's Jest suite.
  Commit: Show card media as alt text in the phone's assistant
  Depends on: 4

- [x] 7. Show each media kind's symbol in the phone's card list (MEDIA-8, CARD-5)
  Goal: `deck-cards.tsx` reads the kinds of the attachments on the shown cards with one `getAttachmentsQuery`
  per list, as desktop's `useAttachmentKinds` does, and maps image, audio, and video to their own symbols; a
  reference with no row keeps the image symbol.
  Reword CARDS.md §Mobile App line 227 to "a card's media file shows as a symbol of its kind", and fix the image-only
  check at `apps/mobile/README.md` (the card list check); run `bun run gen:help`.
  Fix the WHY in `deck-cards.tsx`, which speaks of images alone.
  Add a Jest case for an audio and a video mark.
  Constraints: the phone list only.
  Done when: the phone's Jest suite and `bun run check:docs` pass.
  Commit: Show each media kind's symbol in the phone's card list
  Depends on: none

- [x] 8. Stop naming image formats alone in the format error (MEDIA-4)
  Goal: reword `validation.attachments.format` in en and ru to say the file's format is not supported, without a
  list of formats (question 1); extract and compile the catalogs (`agents/I18N.md`).
  Update any test that pins the old English text.
  Constraints: no error code is added or changed.
  Done when: `bun run check:changed` passes.
  Commit: Stop naming image formats alone in the format error
  Depends on: none

- [x] 9. Tell web that audio and video need the desktop app before their size (MEDIA-9)
  Goal: in `addCardFile` (`libs/core-react/src/lib/card-files.ts:51-63`), throw
  `validation.attachments.media-desktop-only` for an audio or video file before the size check when `addMediaFile`
  is null.
  Add a `card-files` test: on web, an MP3 over 100 MB gets the desktop-only error.
  Constraints: desktop's order of checks stays.
  Done when: the new test passes with `@koloda/core-react`'s suite.
  Commit: Tell web that audio and video need the desktop app before their size
  Depends on: 8

- [x] 10. Sniff untyped pasted files as dropped ones are (MEDIA-10)
  Goal: `handlePaste` (`libs/srs-react/src/lib/cards/card-content-text-area.tsx:142-150`) keeps untyped files and
  filters them with `shouldInsertDroppedFile`, as drop does; rename the helpers if "dropped" no longer fits.
  Add a test: a pasted PNG with an empty type inserts; a pasted untyped text file inserts nothing.
  Constraints: the editor's insertion holding and ordering stay as they are.
  Done when: the new tests pass with `@koloda/srs-react`'s suite.
  Commit: Sniff untyped pasted files as dropped ones are
  Depends on: 9

- [x] 11. Drop getConversationAttachmentBytesError from the srs entry (MEDIA-14)
  Goal: remove `getConversationAttachmentBytesError` from `libs/srs/src/index.ts:38`; keep the function in
  `libs/srs/src/lib/attachments.ts`, unexported if nothing else in the file's tests needs it.
  Done when: `bun run check:changed` passes.
  Commit: Drop getConversationAttachmentBytesError from the srs entry
  Depends on: none

- [x] 12. Correct the media docs and comments (MEDIA-5, MEDIA-11, MEDIA-13, HOST-9)
  Goal: make each line say what the code does at this point in the plan.
  - `apps/electron/IPC.md`: the embed cap error is `validation.attachments.image-too-large` (`:87`);
    `cmd_add_media_file` adds any card file (`:91`); §Media Scheme lists `Content-Security-Policy: sandbox` and why.
  - `docs/decisions/MEDIA-STORAGE.md` §Ruling: the byte-store module is the only writer and the only code that names
    a file's path, which viewers then read; the file is placed before the row's transaction commits (`:22-25`, `:49`).
  - `crates/koloda/src/app/db.rs:28`: the folder holds every kind of card media.
  - `libs/db-sqlite/src/lib/attachment-bytes.ts:88`: drop the plan-like line; the web host keeps its bytes table.
  - `apps/electron-react/README.md:35`: replace the missing `base64.ts` with `media-files.ts`.
  - `apps/electron/README.md:43`: media IPC takes card files by path and in runs too; add the media scheme.
  - `crates/koloda-host/src/wire.rs:32`: `AttachmentFile` is a stored card file of any kind; run
    `bun run gen:host-types`.
  - `libs/native-host/README.md:8`: name the value `apps/electron` imports, and add `src/lib/base64.ts` to the map.
  Constraints: docs and comments only.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Correct the media docs and comments
  Depends on: 2, 3, 4

## Outcome

Every finding is fixed, including those taken from other audits of the round: HOST-1, HOST-3, HOST-9, MOBR-1, MOBR-2,
MOB-3, MOB-7, and CARD-5.
Later tasks for those areas list them as fixed here.

- The media folder is synced only on Unix, so card media can be added on Windows; no Windows run confirmed it.
- The startup sweep keeps a download while its fetch is queued.
- The desktop addon adds card files on a worker of its own, so a large copy no longer holds other windows' commands.
- The phone reads card files through `get_attachment_file`, sweeps card media once a session, shows card media as alt
  text in the assistant, and shows a symbol per media kind in its card list.
- The format error names no formats; web says audio and video need the desktop app before any cap; paste sniffs
  untyped files as drop does, so an untyped paste that is not card media now inserts nothing.
- IPC.md, MEDIA-STORAGE.md, and the media comments and READMEs match the code.

The `card-images` e2e specs passed on web and desktop at `59aa2d89`, with the desktop addon built from this branch.
Left for later: the Windows check and the manual checks (`tasks/DEFERRED.md`).

Spec: docs/specs/CARDS.md
Review: none
Change rounds: 0
