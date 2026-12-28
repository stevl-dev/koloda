# Safe cuts to the agent docs

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/MARKDOWN.md, agents/INDEX.md, agents/VERIFY.md, agents/TESTING.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, crates/koloda-server/README.md (§Running), apps/electron/README.md (§How to run)
Flow: local

## Intent

Shorten the agent docs where nothing is lost, and stop the guides contradicting each other.
Keep what an agent cannot work out from the code, and remove the rest.

This is the first of two tasks.
The second, `agent-docs-short-set`, rewrites the guides as a short set.
It is drafted when the human asks for it, after this one has landed.

- The material comes from a review of the agent docs on 27 Dec 2026, at `9ee1ca72` and again at `037afdb8`.
  The review is not in the repository, so this file restates what the work needs.
- Drafting read the cited lines again at `05bbf34ae`, where this task branches.
  What it corrected is under Scope (§Corrections to the review).
- No check and no app ran.
- Line numbers below are at `05bbf34ae`.

The human has decided:

- Agents still ask before they start an app, an e2e suite, or an emulator.
- App checks may wait. The human runs them in bulk, so a waiting check is not a problem to report.
- The safe cuts come before the short set.

Done when:

- the five contradictions under Scope are gone;
- every app check that waits for the human is in `tasks/CHECKS.md`, grouped by device, with the setup its checks share,
  and none was lost on the way;
- `apps/mobile/README.md` holds neither the device checks nor the dated log, and each trap from the log that is still
  live has a home;
- `agents/VERIFY.md` is about 4 KB instead of 7, and it and `AGENTS.md` send app checks to that file.

## Scope

In: the five contradictions, the app checks in `tasks/DEFERRED.md`, `apps/mobile/README.md` (§Device checks,
§Findings), and `agents/VERIFY.md` with the lines elsewhere that name its Verify block.
Out:

- any rule change beyond questions 1 to 3 and the reading rule in `agents/INDEX.md` (contradiction 4);
- shortening the other guides and the playbooks, `tools/land.ts`, and the rest of `AGENTS.md`: the second task does
  that;
- running the waiting checks, or starting an app, an emulator, or an e2e suite to try a setup step;
- `tasks/archive/` and the specs;
- letting agents start an app without asking, moving the playbooks into skills, and widening `check:changed`.

### Rules while this task runs

This task edits the rules it works by.

- Follow the guides as they are on `main`, not as this branch has them: `git show origin/main:agents/TASKS.md`.
  That covers the Approve and Archive commits, the plan items, and the self-review.
- A new rule counts only once it has landed.

### Contradictions

1. Flaky tests: `agents/TESTING.md:77` says to fix an intermittent failure rather than retry it, and
   `agents/TASKS.md:136` says to re-run the checks on a flake.
2. The e2e suites: `agents/TESTING.md:8` says that agents do not run them to prove a change, and
   `agents/VERIFY.md:17` allows it with approval.
3. Libs with tests: `agents/TESTING.md:252` and `:269` count twelve, and there are thirteen.
   Line 278 names `ui` and `srs-react` as the libs that keep Vitest's isolation.
   `native-host` keeps it too, since its config does not set `isolate`.
4. Reading: `agents/INDEX.md:16` says to read the listed guides and "Nothing else.", and `:119` tells the agent to
   consult others on its own.
5. CI: `apps/mobile/jest.config.js:14` says that CI runs Jest beside the Rust checks.
   They are separate jobs since `faster-ci`.

### App checks

- `tasks/DEFERRED.md` holds 71 entries in 55 KB.
  41 of them, 36 KB, are app checks that wait for the human.
  Every task and audit that looks up its area reads past them.
- `apps/mobile/README.md` holds the phone's standing list, to run after a change to the app (§Device checks, 30 KB, 120
  checks), and a dated log of what building and running the app showed (§Findings, 14 KB).

### Corrections to the review

- Counts: the review saw 65 entries, 40 of them app checks. `main` has moved 44 commits since.
- Devices: the review's headings have no place for the two checks of the design system app.
  They have one heading for real phones, but no Android phone is available (`tasks/DEFERRED.md:225`), so an Android phone
  and an iPhone are two passes.
- The largest entry (`tasks/DEFERRED.md:257`, 8 KB) says that no check added up to 30 Nov 2026 has run.
  §Findings records that the ones a lone phone can run passed on 1 Dec at `73f5ff99`, on an emulator with no desktop,
  sync server, or AI key.
- Entries name device checks by their number in an older list.
  8 is dark mode, 10 a lesson with swipes, 13 the release build's cold start and feel, and 14 the swipe frame rate.
- Five things that the largest entry names have no check in the standing list:
  - the assistant's statistics tool on the phone (`f4e9c431`, `ddfdec45`);
  - Settings → AI and the assistant before sync has started, and a sync error in the device log (`31187e90`);
  - card memory after a deck changes its preset, after a preset is deleted with a successor, and after a sync repair
    (`ca6916bf`);
  - alt text for card media in assistant replies, and the clean-up of unused card files (`59aa2d89`);
  - the release APK that the workflow `Android` builds (`b9433d94`).
- Two setup steps are written down only in §Findings: `adb reverse tcp:8080 tcp:8080`, with which the emulator reaches a
  sync server on the host at `http://localhost:8080`, and the e2e suites' mock AI provider, reached the same way.
- §Findings holds a live trap that the review did not list.
  `apps/mobile/package.json` needs `expo-system-ui`, or Android stays in light mode whatever `userInterfaceStyle` says.
  Nothing imports the package, and nothing in the code says why it is there.
- Two standing checks record their result "Under Findings" (`apps/mobile/README.md:480-481`), a section that goes away.
- `tools/docs.test.ts:371` allows the name `TextDecoderStream` only because §Findings uses it.
- The review did not place two sections of `agents/VERIFY.md`: §Agents must and §Hosts.
- The review wants every check to name an archived task.
  A small fix has no task file, so its checks name the commit's subject instead (question 2).

## Open questions

- [x] 1. Do the waiting app checks move to a file of their own, `tasks/CHECKS.md`, grouped by device? — yes (human,
  2026-12-28), with one heading per pass: web, design system, desktop, Windows, Android emulator, Android phone, iPhone,
  two devices with a sync server, and after a deploy.
- [x] 2. May an agent add the app checks of its change to that list, instead of proposing them and asking each time?
  — yes, for every change (human, 2026-12-28).
  A task adds its checks in the Archive commit.
  A small fix without a task file adds them in its own commit, and names that commit's subject as their source.
  The agent proposes commands only when the human asks for a bulk pass, and still asks before it starts anything.
- [x] 3. Do the checks of a new phone feature also go into `apps/mobile/DEVICE-CHECKS.md`? — yes (human, 2026-12-28).
  A check that passed leaves `tasks/CHECKS.md`, so without that the standing list would stop growing.

## Plan

- [x] 1. Correct the guides that contradict each other
  Goal: settle the five places under §Contradictions.
  - Flaky tests: one guide says both halves, and the other points to it.
    Re-run the checks to get the task on, then fix the test or record it in `tasks/DEFERRED.md`.
  - The e2e suites: `agents/TESTING.md:8` says that agents run them only with approval, per `agents/VERIFY.md`.
  - Libs with tests: drop both counts, and name `ui`, `srs-react`, and `native-host` as the libs that keep Vitest's
    isolation. What `agents/TESTING.md:279` says about file-level mocks holds for the first two.
  - Reading: `agents/INDEX.md:16` says that the guides hold what the code cannot tell, and that the agent reads what
    helps. §Rule to remember says the same.
  - CI: the comment at `apps/mobile/jest.config.js:14` drops its clause about the Rust checks and keeps the rest.
  Constraints: no other rewording.
  The exception in `AGENTS.md` (§Verification) for projects that the change did not touch stays.
  Done when: `bun run check:docs` passes.
  Commit: Correct the guides that contradict each other
  Depends on: none

- [x] 2. Collect the app checks by device
  Goal: `tasks/CHECKS.md` holds the 41 app checks of `tasks/DEFERRED.md`, under the headings of question 1.
  - Each heading starts with the setup that its checks share: the command, a throwaway data folder, and the data to have
    ready, such as decks, card media, or a server.
    Write it as prose and fenced commands, not as list items, so that the test can take each top-level item for a check.
    `KOLODA_USER_DATA` gives desktop its own folder, `crates/koloda-server/README.md` (§Running) starts a server, and
    `apps/mobile/README.md` (§Running) builds the phone app.
    The two `adb reverse` steps of §Findings go here too.
  - A check is one list item: what to do, then what to see.
    Its last line is ``Source: `tasks/archive/<slug>.md`, at `<commit>` ``, or `Source: commit "<subject>"` for a small
    fix.
    Keep what `Evidence:` says is needed to reach the state, such as a row to set in the server's database.
    Drop `Kind:` and `Deferred because:`.
  - Split an entry that names several devices, so that each part sits under its own heading.
    A check that needs data from another device goes under the two-device heading, and an e2e spec to run under its app.
  - The largest entry (`tasks/DEFERRED.md:257`) becomes one check, to run the whole standing list on the emulator.
    It says when the list last ran and on what, from §Findings.
    Each of the five things under §Corrections to the review becomes a check of its own.
    Name checks by what they look at, not by an old number.
  - The iPhone heading says that its checks wait for the broken layouts, whose entry (`:227`) stays where it is.
    The CoreGraphics warning in the entry below it (`:234`) is no check; move it into the layouts entry.
  - `agents/TASKS.md` gains §App checks after §Deferred work: the shape above, and how a check enters (question 2).
    A check that passed is removed, and one that failed becomes a fix or a deferred entry.
    A change that makes a check wrong updates it.
    §Done names the checks beside the deferred entries, and the header of `tasks/DEFERRED.md` names the new file.
  - `tools/docs.test.ts` gains a test beside "deferred work": each check has a `Source:` line in one of the two forms,
    and an archived file that it names exists.
  Constraints: lose no check.
  The commit body says how many entries moved, and lists each check that was merged or dropped, and why.
  The three entries about CI runs (`:730`, `:738`, `:747`) are not app checks and stay.
  Before moving a check, see that the code still does what the check says.
  Drafting saw only that the paths and names in all 41 entries still exist.
  Do not start an app to try the setup; mark each step that nobody has tried.
  After a rebase, look again: a task that landed meanwhile may have added app checks to `tasks/DEFERRED.md`.
  Done when: `tasks/DEFERRED.md` holds no app check; the new test fails for a check with no `Source:` line and for one
  that names a missing file; `bun run check:docs` passes.
  Commit: Collect the app checks by device
  Depends on: none

- [x] 3. Give the phone's device checks a file of their own
  Goal: `apps/mobile/README.md` (§Device checks) moves to `apps/mobile/DEVICE-CHECKS.md` with its text unchanged.
  It stays the standing list to run after a change to the app, while `tasks/CHECKS.md` holds what waits now.
  The README keeps one line that points to it.
  `agents/VERIFY.md:116` and the phone headings of `tasks/CHECKS.md` point to it too.
  Constraints: `bun run check:docs` does not read `tasks/`, so correct the pointers in `tasks/CHECKS.md` and
  `tasks/DEFERRED.md` by hand. Leave `tasks/archive/` alone.
  Done when: no file outside `tasks/archive/` and this one points at the README's §Device checks;
  `bun run check:docs` passes.
  Commit: Move the phone's device checks out of its README
  Depends on: 2

- [x] 4. Cut the phone README's dated log
  Goal: `apps/mobile/README.md` (§Findings) goes, and what still changes what someone does stays.
  - Delete what a comment in the code already says. Drafting found each one, in `apps/mobile`:
    `src/plural-rules.ts`, `src/globals.d.ts`, `src/host/ai-runtime.ts` and its test, `jest.config.js`,
    `src-rust/src/sync.rs`, `src-rust/vault/src/lib.rs`, `native/ubrn.config.yaml`, `src/lesson/lesson-screen.test.tsx`,
    `src/lesson/use-leave-confirmation.ts`, and `src/components/template-editor.tsx`.
  - Keep these under a short §Traps, since JSON files hold no comments and the last two have no file:
    - `--native-bindings` in `native/project.json`: the vault's Kotlin needs those bindings, and only they write the
      ProGuard file that the generated `build.gradle` names. AGP 9 fails without it.
    - `react` and the empty `scripts` in `package.json`: every Expo prebuild writes them.
    - `expo-system-ui` in `package.json`: without it Android stays in light mode.
    - An emulator that was killed boots from its last snapshot, with the app that was installed then. Reinstall it.
    - Text typed through `adb shell input` keeps the on-screen keyboard from resizing the app, so keyboard checks need
      typing on that keyboard.
  - The layouts entry in `tasks/DEFERRED.md` restates what it takes from §Findings: the phone, the iOS version, the
    build, and, for the CoreGraphics warning, its text and the simulator it came from.
  - The two standing checks that record "Under Findings" record in `docs/decisions/MOBILE-HOST.md` (§Why) instead.
    That section says that they are open, and that a failure reopens the ruling.
  - `tools/docs.test.ts` no longer allows `TextDecoderStream`.
  - The rest is a record of passed checks and fixed bugs, and git keeps it.
    By reading, every bug that the log calls open is fixed, except the layouts and the CoreGraphics warning.
  Constraints: move first, delete second. The commit body lists each trap and where it went.
  Done when: no file outside `tasks/archive/` and this one points at §Findings; `bun run check:docs` passes.
  Commit: Keep only the live traps in the phone README
  Depends on: 2, 3

- [x] 5. Shorten the verification guide
  Goal: `agents/VERIFY.md` sends app checks to `tasks/CHECKS.md` and shrinks from 7 KB to about 4.
  - Keep §Launches need approval with its command list, §Suite runs, the two lines of §Agents must not, and how to write
    a check: start state, action, what to see.
  - Replace §Propose agent checks and §Verify block with two rules.
    A change that a user can see adds its checks to the list, as `agents/TASKS.md` (§App checks) says.
    When the human asks for a bulk pass, propose one run per device: the command, what it launches, and the checks it
    covers.
  - Cut §Agents must to what those rules leave: run `bun run check:changed`, and add no check when no user can see the
    change.
  - Cut §Hosts to which heading a check goes under: web by default, desktop or the phone only when the diff touched
    their code, and never the same check twice.
  - Remove §Split of ownership, §When VERIFY is in the prompt, §Relationship to other guides, and §Checklist.
    The opening changes to match.
  - `AGENTS.md` (§Verification) says the same in place of "propose the checks you can run".
  - These lines ask for checks in the list instead of a Verify block, and keep what to look at: `agents/TASKS.md:139`,
    `agents/DEPENDENCIES.md:55`, `agents/ADD-HOTKEY.md:54`, `agents/ADD-HOST-COMMAND.md:44`, and
    `agents/ADD-COLOR-THEME.md:191-201` and `:231`.
    In `agents/TASKS.md`, the report names the checks that the Archive commit will add.
  Constraints: the approval rule for launches does not change.
  Keep the headings §Launches need approval and §Suite runs, which `.github/workflows/nightly.yml`,
  `tools/check-changed.ts`, and other guides point at.
  Leave the rest of `AGENTS.md`. It changes in this last item only, since agents load it from the branch on their own.
  Done when: no guide or playbook asks for a Verify block; `bun run check:docs` passes.
  Commit: Send app checks to the bulk list
  Depends on: 2, 3

## Outcome

The five contradictions are gone, the waiting app checks have a file of their own, and the phone README and the
verification guide are short.
No app code changed, and no app, e2e suite, or emulator ran.

- `tasks/CHECKS.md` holds the 117 checks that wait for the human, under nine headings, one per pass.
  Each heading starts with the setup that its checks share, and a step that nobody has tried is marked.
  `tasks/DEFERRED.md` went from 71 entries to 31, one of them new.
- `agents/TASKS.md` (§App checks) says how a check enters and leaves that list, and `bun run check:docs` fails on a
  check without a source.
- The phone's standing list is `apps/mobile/DEVICE-CHECKS.md`.
  A new phone feature adds its checks there as well as to `tasks/CHECKS.md` (question 3).
- The phone README's dated log is gone, and the traps that still matter are under its §Traps.
- `agents/VERIFY.md` went from 7 KB to 4, and sends app checks to the list instead of asking for a Verify block.
- A deferred entry may name a commit as its source, for a change without a task file.

Checks: `bun run check:changed` passed on `8bf938322`; after it, only files under `tasks/` changed.
On made-up entries, the docs test takes both forms of a source, and fails on none and on a file outside the archive.

Left for later, in `tasks/DEFERRED.md`: a test in `tools/check-affected.test.ts` that can time out on a busy machine.
The second task, `agent-docs-short-set`, is not drafted.

Spec: none — only the agent docs, the check lists, and a docs test changed
Review: blocking 3 (item 2 Constraints: the check of a sync error in the phone's log could never pass, since a deleted file brings no line; TASKS §Entry shape: a failed check or a flaky test of a small fix had no `Source:` that a deferred entry may use; TASKS §Check shape: the check of the phone's statistics tool needs desktop and sat under the emulator), nit 2 (TASKS §Check shape: sizes too near the limits; TASKS §Check shape: no value for the onboarding key); all fixed
Change rounds: 2
