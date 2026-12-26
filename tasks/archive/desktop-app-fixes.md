# Desktop app fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, apps/electron/README.md, apps/electron/IPC.md, libs/native-ipc/README.md, docs/specs/INTERFACE-SETTINGS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/RUST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle the open findings about the desktop app from the audit round of 15-21 Dec 2026.

- DESK-1 to DESK-9 come from `tmp/audits/koloda-audit-2026-12-15-combined.md`, area 8.
  They were audited at `51e2765a`.
- Triage read the cited code again at `2674c8dc`, where this task branches; all nine still hold.
  Two differ from the report: DESK-2 has another cause, and DESK-3 needs more than the report's fix.
- FOUND-1 and FOUND-2 were found during triage, beside DESK-2 and DESK-3.
- Nothing was reproduced: no app ran, and no installer was built.
- Line numbers below are at `2674c8dc`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- the installed Windows app carries Koloda's name and version;
- an assistant run or an optimization stops when its window closes or crashes;
- a pasted file leaves nothing behind after a quit or a crash, and a failed clean-up never fails the paste;
- one trackpad pinch no longer runs through the whole zoom range;
- the desktop docs say which thread runs what, and a test holds the media worker to commands that exist.

## Scope

In: every finding below but FOUND-1.
Out:

- the other areas of the audit round;
- code signing, an app icon, and a workflow that builds installers;
- reopening a window whose page crashed;
- the desktop checks that earlier tasks left in `tasks/DEFERRED.md` under `apps/electron`.

### Should-fix

- DESK-1. Spec violation, Should-fix: the card-file worker is undocumented, and the docs still say that every command
  runs in call order on one thread.
  Decision: fixed by item 7.
  - `apps/electron/src-rust/src/lib.rs:27` and `:155` queue `add_attachment` and `add_attachment_file` on a
    `koloda-media` worker; every other data command stays on `koloda-db`.
  - These say otherwise: `apps/electron/IPC.md:46`, `apps/electron/README.md:56`, `apps/electron/src/koloda-db.ts:6`,
    the module docs at `crates/koloda-host/src/lib.rs:6`, and the INVARIANT at `src-rust/src/lib.rs:95-96`.
- DESK-2. Risk, Should-fix: the Windows installer is built with executable editing off, so the installed app keeps
  Electron's name and version.
  Decision: fixed by item 1.
  - `apps/electron/electron-builder.yml:45-51` sets `signAndEditExecutable: false`.
    Its WHY says that rcedit pulls winCodeSign, whose archive needs Developer Mode or admin rights to extract.
  - That no longer holds. The installed electron-builder, 26.17.0, edits the executable with the `resedit` package
    (`app-builder-lib/out/util/resEdit.js`); only signing fetches winCodeSign.
    Its own option for this case is `signExecutable: false`, which skips signing and still writes the name, version,
    and icon (`app-builder-lib/out/options/winOptions.d.ts`).
  - So the report's question, whether Windows installers are only local builds, needs no answer: one setting fits both.
- FOUND-1. Risk, Should-fix: the app has no icon on any platform.
  Decision: skipped, per question 1: deferred until there is artwork.
  - `electron-builder.yml` names `build/icon.icns`, `build/icon.ico`, and `build/icons`.
    `apps/electron/build/` does not exist and never did; git history holds only the Tauri logo of the removed Tauri app.
  - electron-builder does not fail on a missing icon. It logs "application icon is not set" and uses Electron's.
  - The only Koloda artwork is the wordmark in `libs/ui/src/lib/ui/koloda-logo.tsx`.

### Later

- DESK-3. Risk, Later: an AI run keeps calling the provider and the write tools after its window is gone.
  Decision: fixed by item 2.
  - `apps/electron/src/ai-ipc.ts:176-219` starts a run that only `cmd_ai_abort` aborts (`:222-224`).
    `sendStreamEvent` drops events for a destroyed sender (`:26-29`), but the run goes on, and its tools still write:
    `createDeck` (`:119`) and `setSettingsValues` (`:120`).
  - A normal close interrupts runs first, so this takes a crashed page or a forced close after the deadline
    (`window.ts`, `forceCloseWindow`).
  - The report's fix listens for `destroyed`. That covers the forced close only.
    A crashed page emits `render-process-gone`, and its `webContents` lives on until the window closes.
  - The tools check the abort signal before each write, so an abort is enough.
- FOUND-2. Risk, Later: an optimization goes on after its page crashed.
  Decision: fixed by item 2.
  - `apps/electron/src/optimizer-ipc.ts:14` listens for `destroyed` alone, the same gap as in DESK-3.
    It costs only processor time: nothing is saved without the user.
- DESK-4. Risk, Later: a pasted file's staging copy outlives the app, and its folder is shared by every instance.
  Decision: fixed by item 3.
  - `apps/electron/src/media-ipc.ts:161-208`: `MediaPastes` knows its files only in memory, and drops idle ones only at
    the next `write`. A quit or a crash during a paste leaves a `.part` file of up to 500 MiB in `<tmp>/koloda-pastes`,
    and no later start removes it. Windows does not clean its temporary folder by itself.
  - `apps/electron/IPC.md:101` says that a paste with no run for 10 minutes is removed.
    That holds only while the app runs and another paste arrives.
  - The system's temporary folder is shared by instances that the single-instance lock keeps apart (`main.ts:39-44`),
    so a sweep there could remove another instance's paste.
- DESK-5. Risk, Later: a failed clean-up reports a stored paste as failed.
  Decision: fixed by item 3.
  - `media-ipc.ts:183-189`: once `addFile` stored the attachment, `drop` runs `rm` inside the `try`.
    If `rm` throws, the renderer shows an error for a file that was stored.
    On Windows `rm` can fail with `EBUSY` or `EPERM` while a scanner holds the file.
  - Two more paths share the cause. `dropIdle` (`:171`) fails a new paste when an old one's file cannot be removed,
    and a `drop` that throws in the `catch` (`:187`) hides the error that led there.
- DESK-6. Risk, Later: one trackpad pinch can zoom through the whole range.
  Decision: fixed by item 4, per question 3.
  - `apps/electron-react/src/app/use-electron-zoom.ts:35-45` takes a full 0.5 step for each Ctrl or Cmd wheel event.
    Chromium reports a pinch as a stream of Ctrl+wheel events with small `deltaY`, and a high-resolution wheel sends
    several events per notch, so one gesture can reach the limit of 3 (`apps/electron/src/preload.ts:6-8`).
- DESK-7. Product decision, Later: on Windows the database and every card file live in the roaming profile.
  Decision: fixed by item 5, per question 2.
  - `apps/electron/src/main.ts:22-28` uses `app.getPath("appData")`, which is `%APPDATA%` (Roaming) on Windows.
  - Card files sit beside the database and can be 500 MiB each.
    Where roaming profiles are on, Windows copies that folder at each sign-in and sign-out.
- DESK-8. Spec violation, Later: the preload's `getPathForFile` is missing from the bridge docs, and two comments still
  say "audio or video".
  Decision: fixed by item 7.
  - `apps/electron/src/preload.ts:30` exposes `getPathForFile`. Neither `IPC.md` (§Preload Bridge) nor
    `apps/electron/README.md:53` lists it.
  - `libs/native-ipc/src/index.ts:146-147` and `apps/electron-react/src/app/media-files.ts:7-8` say "audio or video
    file" where every card file, images included, now takes that path.
- DESK-9. Risk, Later: the media worker picks its commands by string, so a rename silently puts the copy back on the
  database worker.
  Decision: fixed by item 6.
  - `src-rust/src/lib.rs:27` lists the names, and `call` matches against them (`:155`).
    The names live in `crates/koloda-host`; renaming one there still compiles.

### Resolved deferred entries

None. The entries under `apps/electron` in `tasks/DEFERRED.md` are checks by hand, which this task does not replace.

## Open questions

- [x] 1. FOUND-1: where does the app icon come from? — Deferred (human, 2026-12-26).
- [x] 2. DESK-7: does Windows data move to `%LOCALAPPDATA%\koloda`? — Yes, with no code that moves an old folder: the
  project is in pre-release (`agents/BACKWARDS-COMPATIBILITY.md`) (human, 2026-12-26).
- [x] 3. DESK-6: is one step per 50 pixels of wheel travel fine, to be tuned once a trackpad is at hand? — Yes (human,
  2026-12-26). Nobody has measured a notch or a pinch yet, so the feel is a check by hand.

## Plan

- [x] 1. Write the app's name and version into the Windows executable (DESK-2)
  Goal: `win` in `electron-builder.yml` sets `signExecutable: false` in place of `signAndEditExecutable: false`.
  The WHY says that installers are unsigned, and that signing would fetch winCodeSign, whose archive holds symlinks
  that Windows extracts only in Developer Mode or as admin.
  Constraints: `apps/electron/electron-builder.yml` only. The icon paths stay as they are (question 1).
  Done when: no config sets `signAndEditExecutable`.
  Manual verify, on Windows without Developer Mode: `nx run @koloda/electron:build` succeeds, and the properties of the
  installed `KOLODA.exe` show KOLODA as product name and description.
  Commit: Write the app's name into the Windows executable
  Depends on: none

- [x] 2. Stop a run whose window is gone (DESK-3, FOUND-2)
  Goal: a chat run aborts, and an optimization cancels, when its page crashes or its window is destroyed.
  - One helper beside `sendPush` in `ipc-handlers.ts` calls back once on `destroyed` or `render-process-gone` of a
    `WebContents`, and returns a function that stops listening. Its WHY says why both events are needed.
  - `cmd_ai_chat_stream` uses it from `beginRequest` on, so a page lost during the secrets read counts too.
    Every way out of the run stops listening.
  - `optimizer-ipc.ts` uses it in place of its own listener.
  - IPC.md (§AI Streaming, §FSRS Optimizer) says that closing or crashing the window ends the run.
  Constraints: a write already under way finishes, as on a cancel. The close handshake does not change.
  Done when: tests in `ai-ipc.test.ts` show that each of the two events aborts the run's signal, also during the secrets
  read, and that an ended run leaves no listener; `optimizer-ipc.test.ts` covers the crash;
  `bun run check:changed` passes.
  Commit: Stop assistant and optimizer runs whose window is gone
  Depends on: none

- [x] 3. Leave no pasted file behind (DESK-4, DESK-5)
  Goal: pastes are staged in `<userData>/pastes`, which the instance lock covers, and each start empties that folder.
  - `registerMediaIpc` passes the folder; `MediaPastes` no longer has a default for it.
  - The folder is emptied once, before the first paste writes to it. A failure to empty it does not fail the paste.
  - `drop` never throws: removing a staged file is best effort, and the next start removes what stayed.
  - IPC.md (§Media) names the folder and both clean-ups; the INVARIANT above `MediaPastes` follows.
  Constraints: main still names the files itself. No clean-up of the old `<tmp>/koloda-pastes`.
  Done when: tests in `media-ipc.test.ts` show that a file left in the folder is gone after a new `MediaPastes` took its
  first paste, that an attachment is returned when its staged file cannot be removed, and that a run out of order still
  reports its own error then; `bun run check:changed` and `bun run check:docs` pass.
  Commit: Leave no pasted file behind after a quit or a crash
  Depends on: none

- [x] 4. Zoom by wheel travel, not by wheel event (DESK-6, per question 3)
  Goal: `useElectronZoom` adds up `deltaY` and takes one step each time the sum reaches 50 pixels, then starts from 0.
  A change of direction starts from 0 too. One event gives at most one step.
  - INTERFACE-SETTINGS.md (§Desktop Zoom) says that a trackpad pinch zooms as well, a step at a time as it goes on.
  - `bun run gen:help` runs after the spec change.
  Constraints: the zoom keys, the step size, and the limits do not change. A sideways scroll still does nothing.
  Done when: tests in `use-electron-zoom.test.ts` cover one large event, many small ones, and a change of direction;
  the cases that send a `deltaY` of 1 use a notch instead; `bun run check:changed` and `bun run check:docs` pass.
  Manual verify, on desktop: Ctrl with one wheel notch gives one step; a short trackpad pinch gives a step or two.
  Commit: Zoom by how far the wheel turns, not per event
  Depends on: none

- [x] 5. Keep Windows data in the local profile (DESK-7, per question 2)
  Goal: on Windows `configureUserData` uses `%LOCALAPPDATA%\koloda`. Electron's `getPath` has no name for that folder,
  so it reads the environment variable, and falls back to `appData` when it is unset.
  - `apps/electron/README.md` names the user-data directory of each platform.
  Constraints: Linux, macOS, and `KOLODA_USER_DATA` do not change. Nothing moves an existing folder.
  Done when: `bun run check:changed` and `bun run check:docs` pass.
  Manual verify, on Windows: a first start creates `%LOCALAPPDATA%\koloda\koloda.db`.
  Commit: Keep the desktop's Windows data out of the roaming profile
  Depends on: none

- [x] 6. Hold the media worker to commands that exist (DESK-9)
  Goal: a unit test in `src-rust/src/lib.rs` checks that `koloda_host::command` finds each name in `MEDIA_COMMANDS`.
  Constraints: the list stays in the addon; the phone does not use it.
  Done when: `nx run @koloda/electron:test-rust` passes, and the test fails with a misspelled name.
  Commit: Test that the media worker's commands exist
  Depends on: none

- [x] 7. Say which desktop thread runs what (DESK-1, DESK-8)
  Goal: the docs match the addon and the preload.
  - `IPC.md` (§Data Commands), the README's addon entry, and `koloda-db.ts` say that the two commands that add a card
    file run on a media worker of their own, and that only their caller orders them after other commands.
  - The INVARIANT in `lib.rs` speaks of the database worker, and the module docs of `koloda-host` leave the thread to
    the host.
  - `IPC.md` (§Preload Bridge) and the README's preload entry list `getPathForFile`.
  - The comments in `libs/native-ipc/src/index.ts` and `media-files.ts` say "card file".
  Constraints: docs and comments only.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Say which desktop thread runs what
  Depends on: 3, 5

Items 1 to 5 fix bugs already on `main`, so their commits carry `Escapes:`: `8f61befb` for item 1, `97d59e09` for
item 2, `ab0a3c3e` for item 3, `fc7f4c31` for item 4, and `14c59fca` for item 5.

## Outcome

Ten of the eleven findings are fixed. FOUND-1, the missing app icon, is skipped per question 1.

- The Windows installer config leaves only signing off, so electron-builder writes the app's name and version into the
  executable.
- An assistant run aborts, and an optimization cancels, when its window closes or its page crashes.
- Pasted files are staged in `<userData>/pastes`, which each start empties, and a clean-up that fails no longer fails the
  paste. What an older version left in `<tmp>/koloda-pastes` stays there.
- The wheel and a trackpad pinch zoom by a step for each 50 pixels of travel. That number is an estimate.
- Windows data goes to `%LOCALAPPDATA%\koloda`; nothing moves an existing folder.
- A test holds the media worker to commands that exist, and the docs say which thread runs what.

Checks: the steps of `bun run check:changed` passed on the tip before Archive.
The desktop e2e specs `zoom` and `card-images` passed (3 tests); neither turns the wheel or pastes a file without a path.
The agent's self-review found nothing to change; no independent review ran.
No installer was built, and nothing ran on Windows.
The checks by hand and the app icon are in `tasks/DEFERRED.md`.

Spec: docs/specs/INTERFACE-SETTINGS.md
Review: blocking 2 (INTERFACE-SETTINGS §Desktop Zoom: a slow wheel notch no longer zoomed on macOS; TESTING §Coverage: a paste whose folder cannot be emptied had no test), nit 2 (item 7: the host README's "They" read as the two add commands; MARKDOWN §One Sentence Per Line: two sentences on a line in the desktop README), all fixed after landing; out of scope 2 (`apps/electron/src/main.ts` still speaks of one FIFO worker; the Linux deb target has no maintainer)
Change rounds: 0
