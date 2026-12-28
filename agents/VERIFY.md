# Verification Guide for AI Agents

This guide defines how an agent proves a change.
Unit and integration tests are the agent's own proof (`agents/TESTING.md`).
What only a running app can show goes on the list in `tasks/CHECKS.md`, which the human runs in bulk.
A check that waits there is normal and holds nothing up.

## Agents must

- Run `bun run check:changed`, or the scoped commands from `agents/TESTING.md` (§Running) for the packages touched.
- When a user can see the change, add its checks to the list, as `agents/TASKS.md` (§App checks) says.
  Add none for wiring, exports, or anything else that no user can see.
- When the human asks for a bulk pass, propose one run per device: the command, what it launches, whether a window
  appears, and the checks it covers.
  Run what the human approves, and report each result.

## Agents must not

- Claim the UI works because unit tests passed.
- Ask the human to "test the assistant" or "check settings" without concrete paths.

## Launches need approval

A launch is any command that starts an app, a dev server, a Playwright run, or an emulator.
Never run one without the human's approval for that command in this session.

These commands launch:

- `nx run @koloda/web:serve`, `nx run @koloda/electron:serve`, `nx run @koloda/electron-react:serve`,
  `nx run @koloda/design-system:serve`, or any other long-lived app process.
- `nx run @koloda/mobile:start` (Metro), `nx run @koloda/mobile:android`, or `emulator -avd koloda`.
- `nx run @koloda/mobile:ios`, `nx run @koloda/mobile:ios-release`, or booting an iOS simulator.
- A command that includes a Playwright suite:
  - `nx run web-e2e:e2e`, `nx run electron-e2e:e2e`, `nx run @koloda/electron:test:e2e`, or a filtered Playwright spec.
  - `nx run @koloda/web:test` or `nx run web-e2e:test`, which run the web suite.
  - `nx run @koloda/electron:test` without `-c unit`, which also runs the desktop suite.
  - `bun run check:web-all`, or `nx run-many` or `nx affected` over `test` without a lib filter.
- A Playwright script of the agent's own, even a headless one.

## Suite runs

The Playwright suites (`apps/web-e2e`, `apps/electron-e2e`) do not run in the CI `checks` job that gates `main`.
They are too heavy to run on every push, so do not add them to `checks`, `bun run check:push`, or
`bun run check:changed`.
The web suite runs on the GitHub Pages deploy, before the build is published, and every night on `main`
(`.github/workflows/nightly.yml`).

While the project is early, no task waits on a suite run, and neither Archive nor the landing gate asks for one.

- An item that adds or edits e2e cases is done when the specs typecheck.
  A typecheck proves the specs compile, not that they pass.
- A red suite can sit on `main` until the human runs it and chooses when to fix it.
- A red web suite holds the public demo at its last published build (`docs/decisions/APP-ROLES.md`).
- Bring back a recorded suite run per task when the desktop app ships to users.

## Writing a check

- Start from a reachable UI state (named route, deck, conversation), not from an internal function.
- Name the action the human takes (click, key, submit), not the store method.
- Name the observable result (copy, list row, disabled control, restored messages).
- Prefer a check that would fail if the bug were real, and add a cancel or refusal path when the change adds a guard.

Put it under the web heading by default.
Put it under desktop only when the diff touched `apps/electron`, `apps/electron-react`, desktop IPC, or desktop-owned
persistence, and under a phone heading only when it touched `apps/mobile`.
Never list the same check twice, unless the change differs per host.
`apps/mobile/DEVICE-CHECKS.md` is the phone's standing list.
A new phone feature adds its checks there as well as to `tasks/CHECKS.md`, which a check leaves once it has passed.
A change that alters a check on that list updates it there.
