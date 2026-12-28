# Safe cuts to the agent docs

Status: draft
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
- every app check that waits for the human is in one list, grouped by device, with the setup its checks share
  (question 1), and none was lost on the way;
- `apps/mobile/README.md` holds neither the device checks nor the dated log, and each trap from the log that is still
  live has a home;
- `agents/VERIFY.md` is about 4 KB instead of 7, and agrees with `AGENTS.md` on what an agent does with an app check
  (question 2).

## Scope

In: the five contradictions, the app checks in `tasks/DEFERRED.md`, `apps/mobile/README.md` (§Device checks,
§Findings), and `agents/VERIFY.md` with the lines elsewhere that name its Verify block.
Out:

- any rule change beyond questions 1 and 2 and the reading rule in `agents/INDEX.md` (contradiction 4);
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
- `apps/mobile/README.md` holds the phone's standing list, to run after a change to the app (§Device checks, 120 checks,
  30 KB), and a dated log of what building and running the app showed (§Findings, 14 KB).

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
  A small fix has no task file, so its checks have none to name (question 2).

## Open questions

- [ ] 1. Do the waiting app checks move to a file of their own, `tasks/CHECKS.md`, grouped by device? — open.
  Recommended: yes, with one heading per pass: web, design system, desktop, Windows, Android emulator, Android phone,
  iPhone, two devices with a sync server, and after a deploy.
  The alternative keeps them in `tasks/DEFERRED.md`; then only the phone's list and log leave the README.
- [ ] 2. May an agent add the app checks of its change to that list, instead of proposing them and asking each time?
  — open.
  Recommended: yes, for every change. A task adds its checks in the Archive commit.
  A small fix without a task file adds them in its own commit, and names that commit's subject as their source.
  The agent proposes commands only when the human asks for a bulk pass, and still asks before it starts anything.
  One alternative is tasks only: a small fix then lists its checks in its report, as now.
  The other keeps today's rule: propose, ask, and put on the list only what nobody ran.

## Plan

Not written yet. Both questions change how the work splits into commits.

## Outcome

Not started.
